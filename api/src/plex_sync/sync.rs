use std::collections::HashMap;

use nats_jobs::Publisher;
use serde::Serialize;
use sqlx::PgPool;
use time::{Duration, OffsetDateTime};
use tracing::warn;
use uuid::Uuid;

use super::catalogue::Catalogue;
use super::client::{EPISODE, Item, MOVIE, PlexServer, SHOW};
use super::reconcile::{Observed, reconcile};
use kobbler_db::repositories::plex_sync;
use kobbler_db::repositories::plex_sync::WatchState;
use kobbler_db::repositories::plex_sync::{Link, Server, Title};

#[derive(Debug, Default, Serialize)]
pub struct SyncSummary {
    pub links: usize,
    pub to_plex: usize,
    pub to_kobbler: usize,
    pub unmatched: usize,
    pub errors: Vec<String>,
}

#[derive(Default)]
struct LinkOutcome {
    to_plex: usize,
    to_kobbler: usize,
    unmatched: usize,
    changed_movies: Vec<Uuid>,
    changed_episodes: Vec<Uuid>,
}

/// Everyone gets a full sync this often, which also catches what Plex's webhooks miss.
const FULL_SYNC_EVERY: Duration = Duration::minutes(10);
/// Kobbler changes go to Plex once none have been made for this long, so a playing title isn't
/// pushed on every progress save...
const SETTLE: Duration = Duration::seconds(30);
/// ...though one played for a long time still sends its position now and then.
const MAX_WAIT: Duration = Duration::minutes(5);

#[derive(Debug, Clone, Copy)]
pub enum Scope {
    /// People with kobbler changes to send, or whose last full sync is old.
    Due,
    Everyone,
    /// The one person Plex knows by this account id.
    Account(i64),
}

impl Scope {
    fn includes(self, link: &Link, now: OffsetDateTime) -> bool {
        match self {
            Scope::Everyone => true,
            Scope::Account(id) => link.plex_account_id == id,
            Scope::Due => {
                let stale = link
                    .last_synced_at
                    .is_none_or(|t| now - t >= FULL_SYNC_EVERY);
                let settled = match (link.pending_since, link.changed_at) {
                    (Some(first), Some(latest)) => {
                        now - latest >= SETTLE || now - first >= MAX_WAIT
                    }
                    _ => false,
                };
                stale || settled
            }
        }
    }
}

pub async fn sync(pool: &PgPool, publisher: &Publisher, scope: Scope) -> SyncSummary {
    let mut summary = SyncSummary::default();
    let (server, links) = match load(pool).await {
        Ok(Some(found)) => found,
        Ok(None) => return summary,
        Err(e) => {
            summary.errors.push(e);
            return summary;
        }
    };
    let now = OffsetDateTime::now_utc();
    let links: Vec<Link> = links
        .into_iter()
        .filter(|l| scope.includes(l, now))
        .collect();
    if links.is_empty() {
        return summary;
    }
    let catalogue = match Catalogue::load(pool).await {
        Ok(c) => c,
        Err(e) => {
            summary
                .errors
                .push(format!("Failed to load the library: {e}"));
            return summary;
        }
    };
    let plex = PlexServer::new(&server.base_url, &client_id(&server));

    for link in links {
        summary.links += 1;
        let result = sync_link(pool, &plex, &catalogue, &link).await;
        let error = match result {
            Ok(outcome) => {
                summary.to_plex += outcome.to_plex;
                summary.to_kobbler += outcome.to_kobbler;
                summary.unmatched += outcome.unmatched;
                reindex(pool, publisher, &outcome).await;
                None
            }
            Err(e) => Some(format!("{}: {e}", link.plex_title)),
        };
        if let Some(e) = &error {
            warn!(user_id = %link.user_id, "Plex sync: {e}");
            summary.errors.push(e.clone());
        }
        if let Err(e) =
            plex_sync::record_link_sync(pool, link.user_id, link.changed_at, error.as_deref()).await
        {
            summary
                .errors
                .push(format!("Failed to record Plex sync: {e}"));
        }
    }
    summary
}

pub fn client_id(server: &Server) -> String {
    format!("kobbler-{}", server.id)
}

async fn load(pool: &PgPool) -> Result<Option<(Server, Vec<Link>)>, String> {
    let server = plex_sync::get_server(pool)
        .await
        .map_err(|e| format!("Failed to load the Plex server: {e}"))?;
    let Some(server) = server else {
        return Ok(None);
    };
    let links = plex_sync::list_links(pool)
        .await
        .map_err(|e| format!("Failed to list Plex links: {e}"))?;
    Ok(Some((server, links)))
}

async fn sync_link(
    pool: &PgPool,
    plex: &PlexServer,
    catalogue: &Catalogue,
    link: &Link,
) -> Result<LinkOutcome, String> {
    let matched = plex_titles(plex, catalogue, &link.token).await?;
    let kobbler = plex_sync::kobbler_states(pool, link.user_id)
        .await
        .map_err(|e| e.to_string())?;
    let mut agreed = plex_sync::baselines(pool, link.user_id)
        .await
        .map_err(|e| e.to_string())?;
    let mut outcome = LinkOutcome {
        unmatched: matched.unmatched,
        ..Default::default()
    };
    let mut errors = Vec::new();
    let mut next = HashMap::new();

    for (title, copies) in &matched.titles {
        let Some(item) = copies.iter().max_by_key(|c| c.last_viewed()) else {
            continue;
        };
        let plex_side = Observed {
            state: plex_state(item),
            changed_at: item.last_viewed(),
        };
        let kobbler_side = kobbler.get(title).map_or(
            Observed {
                state: WatchState::EMPTY,
                changed_at: None,
            },
            |k| Observed {
                state: k.state,
                changed_at: Some(k.updated_at),
            },
        );
        let baseline = agreed.remove(title);
        let plan = reconcile(plex_side, kobbler_side, baseline);
        let mut settled = plan.target;

        let mut failed = false;
        for copy in copies {
            let current = plex_state(copy);
            if current.same(&plan.target) {
                continue;
            }
            match push(plex, &link.token, copy, current, plan.target).await {
                Ok(()) => outcome.to_plex += 1,
                Err(e) => {
                    errors.push(format!("updating Plex item {}: {e}", copy.rating_key));
                    failed = true;
                }
            }
        }
        if failed {
            match baseline {
                Some(b) => settled = b,
                None => continue,
            }
        }
        if plan.to_kobbler {
            let played_at = item.last_viewed().unwrap_or_else(OffsetDateTime::now_utc);
            match plex_sync::set_kobbler_state(pool, link.user_id, *title, plan.target, played_at)
                .await
            {
                Ok(()) => {
                    outcome.to_kobbler += 1;
                    match title {
                        Title::Movie(id) => outcome.changed_movies.push(*id),
                        Title::Episode(id) => outcome.changed_episodes.push(*id),
                    }
                }
                Err(e) => return Err(format!("saving watch state: {e}")),
            }
        }
        next.insert(*title, settled);
    }

    plex_sync::replace_baselines(pool, link.user_id, &next)
        .await
        .map_err(|e| e.to_string())?;
    match errors.first() {
        None => Ok(outcome),
        Some(first) => Err(format!(
            "{} of {} Plex updates failed (first: {first})",
            errors.len(),
            outcome.to_plex + errors.len()
        )),
    }
}

fn plex_state(item: &Item) -> WatchState {
    WatchState::new(item.watched(), item.position_seconds())
}

/// Plex's scrobble and unscrobble each clear the resume point, and a progress update to 0 does
/// not, so clearing a position on an unwatched title is an unscrobble too.
async fn push(
    plex: &PlexServer,
    token: &str,
    item: &Item,
    current: WatchState,
    target: WatchState,
) -> Result<(), super::client::PlexError> {
    let key = &item.rating_key;
    if target.watched {
        if !current.watched {
            plex.scrobble(token, key).await?;
        }
        return Ok(());
    }
    if current.watched || (current.position_seconds.is_some() && target.position_seconds.is_none())
    {
        plex.unscrobble(token, key).await?;
    }
    if let Some(p) = target.position_seconds {
        plex.set_position(token, key, p).await?;
    }
    Ok(())
}

/// A title can be in Plex more than once: another version, or another library.
struct Matched {
    titles: Vec<(Title, Vec<Item>)>,
    unmatched: usize,
}

async fn plex_titles(
    plex: &PlexServer,
    catalogue: &Catalogue,
    token: &str,
) -> Result<Matched, String> {
    let sections = plex.sections(token).await.map_err(|e| e.to_string())?;
    let mut titles: Vec<(Title, Vec<Item>)> = Vec::new();
    let mut index: HashMap<Title, usize> = HashMap::new();
    let mut unmatched = 0;
    let mut keep = |title: Option<Title>, item: Item| match title {
        Some(t) => match index.get(&t) {
            Some(&i) => titles[i].1.push(item),
            None => {
                index.insert(t, titles.len());
                titles.push((t, vec![item]));
            }
        },
        None => unmatched += 1,
    };
    for section in sections {
        match section.kind.as_str() {
            "movie" => {
                for item in plex
                    .items(token, &section.key, MOVIE)
                    .await
                    .map_err(|e| e.to_string())?
                {
                    keep(catalogue.movie(&item), item);
                }
            }
            "show" => {
                let shows: HashMap<String, Vec<String>> = plex
                    .items(token, &section.key, SHOW)
                    .await
                    .map_err(|e| e.to_string())?
                    .into_iter()
                    .map(|s| (s.rating_key.clone(), s.guids().map(String::from).collect()))
                    .collect();
                for item in plex
                    .items(token, &section.key, EPISODE)
                    .await
                    .map_err(|e| e.to_string())?
                {
                    let show_guids = item
                        .grandparent_rating_key
                        .as_ref()
                        .and_then(|k| shows.get(k))
                        .map(Vec::as_slice)
                        .unwrap_or_default();
                    keep(catalogue.episode(&item, show_guids), item);
                }
            }
            _ => {}
        }
    }
    Ok(Matched { titles, unmatched })
}

async fn reindex(pool: &PgPool, publisher: &Publisher, outcome: &LinkOutcome) {
    for id in &outcome.changed_movies {
        crate::queue::enqueue_movie_index(pool, publisher, *id).await;
    }
    if outcome.changed_episodes.is_empty() {
        return;
    }
    match plex_sync::show_ids_for_episodes(pool, &outcome.changed_episodes).await {
        Ok(shows) => {
            for id in shows {
                crate::queue::enqueue_tv_show_index(pool, publisher, id).await;
            }
        }
        Err(e) => warn!("Plex sync: finding shows to reindex: {e}"),
    }
}
