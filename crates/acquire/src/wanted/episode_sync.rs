//! Keeps episode wants and their Kobload patterns in step. A TV season shares
//! one pattern keyed by the season id; a sport event has its own, keyed by the
//! episode id.

use std::collections::{BTreeMap, HashSet};

use nats_jobs::{JobContext, Publisher};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use super::want_sync::{self, is_active, still_unanswered};
use kobbler_db::repositories::tv_episodes;
use kobbler_db::repositories::tv_episodes::EpisodeWantState;

pub fn should_have_pattern(episode: &EpisodeWantState) -> bool {
    want_sync::should_have_pattern(&episode.want_status, episode.has_file, "imported")
}

fn wants_now(episode: &EpisodeWantState) -> bool {
    is_active(&episode.want_status) && !episode.has_file
}

/// Sends `wanted` for the season, or with none re-pushes the season so
/// Kobload drops what is no longer wanted.
pub async fn queue_season(
    pool: &PgPool,
    publisher: &Publisher,
    season: &[&EpisodeWantState],
    wanted: Vec<Uuid>,
    refresh: bool,
) -> bool {
    let Some(first) = season.first() else {
        return false;
    };
    if wanted.is_empty() && !refresh {
        return false;
    }
    let (job_type, payload) = if first.sport {
        (
            "sports_want",
            json!({ "show_id": first.show_id, "season_id": first.season_id, "episode_ids": wanted }),
        )
    } else {
        let episode_ids = (!wanted.is_empty()).then_some(wanted.clone());
        (
            "tv_want",
            json!({
                "show_id": first.show_id,
                "season_id": first.season_id,
                "episode_ids": episode_ids,
                "refresh_only": wanted.is_empty(),
            }),
        )
    };
    want_sync::queue(
        pool,
        publisher,
        job_type,
        ("season_id", first.season_id),
        payload,
        JobContext::for_entity("tv_season", first.season_id, "Wanting episodes".to_string()),
    )
    .await
}

fn fileless(season: &[&EpisodeWantState]) -> Vec<Uuid> {
    season
        .iter()
        .filter(|e| wants_now(e))
        .map(|e| e.id)
        .collect()
}

fn by_season(rows: &[EpisodeWantState]) -> BTreeMap<Uuid, Vec<&EpisodeWantState>> {
    let mut seasons: BTreeMap<Uuid, Vec<&EpisodeWantState>> = BTreeMap::new();
    for row in rows {
        seasons.entry(row.season_id).or_default().push(row);
    }
    seasons
}

/// After an unwant or a lost file: re-send what is still wanted and bring the
/// pattern holding `touched` up to date, or drop it when nothing needs it.
pub async fn resync(
    pool: &PgPool,
    publisher: &Publisher,
    touched: &[Uuid],
) -> kobbler_db::repositories::Result<()> {
    let rows = tv_episodes::want_states_in_seasons_of(pool, touched).await?;
    let touched: HashSet<Uuid> = touched.iter().copied().collect();
    for season in by_season(&rows).values() {
        if season[0].sport {
            for event in season.iter().filter(|e| touched.contains(&e.id)) {
                if !should_have_pattern(event) {
                    want_sync::drop_pattern(publisher, event.id.to_string()).await;
                }
            }
            queue_season(pool, publisher, season, fileless(season), false).await;
        } else if season.iter().any(|e| should_have_pattern(e)) {
            queue_season(pool, publisher, season, fileless(season), true).await;
        } else {
            want_sync::drop_pattern(publisher, season[0].season_id.to_string()).await;
        }
    }
    Ok(())
}

pub async fn on_file_returned(
    pool: &PgPool,
    publisher: &Publisher,
    episode: Uuid,
) -> kobbler_db::repositories::Result<()> {
    if let Some(row) = tv_episodes::get(pool, episode).await?
        && is_active(&row.want_status)
    {
        tv_episodes::set_want_status_batch(pool, &[episode], "none").await?;
        resync(pool, publisher, &[episode]).await?;
    }
    Ok(())
}

pub async fn drop_patterns(publisher: &Publisher, sources: Vec<Uuid>) {
    for source in sources {
        want_sync::drop_pattern(publisher, source.to_string()).await;
    }
}

/// What the seasons of some episodes want, read while those episodes still exist.
pub struct Deletion {
    rows: Vec<EpisodeWantState>,
    deleted: HashSet<Uuid>,
}

impl Deletion {
    pub async fn of(pool: &PgPool, episodes: &[Uuid]) -> kobbler_db::repositories::Result<Self> {
        Ok(Self {
            rows: tv_episodes::want_states_in_seasons_of(pool, episodes).await?,
            deleted: episodes.iter().copied().collect(),
        })
    }

    /// Once they are gone, Kobload is left with what each season still wants.
    pub async fn settle(self, pool: &PgPool, publisher: &Publisher) {
        for season in by_season(&self.rows).values() {
            let (deleted, left): (Vec<_>, Vec<_>) = season
                .iter()
                .copied()
                .partition(|e| self.deleted.contains(&e.id));
            if season[0].sport {
                let events = deleted
                    .into_iter()
                    .filter(|e| should_have_pattern(e))
                    .map(|e| e.id)
                    .collect();
                drop_patterns(publisher, events).await;
            } else if left.iter().any(|e| should_have_pattern(e)) {
                queue_season(pool, publisher, &left, fileless(&left), true).await;
            } else {
                drop_patterns(publisher, vec![season[0].season_id]).await;
            }
        }
    }
}

pub struct CheckOutcome {
    pub resent: usize,
    pub dropped: usize,
    pub settled: Vec<Uuid>,
}

/// The daily reconcile. `patterns` is every Kobload source id, or `None`
/// when Kobload could not be listed, in which case wants are only re-sent.
pub async fn check(
    pool: &PgPool,
    publisher: &Publisher,
    patterns: Option<&HashSet<Uuid>>,
) -> kobbler_db::repositories::Result<CheckOutcome> {
    let pattern_ids: Vec<Uuid> = patterns.into_iter().flatten().copied().collect();
    let rows = tv_episodes::want_states_for_check(pool, &pattern_ids).await?;
    let mut outcome = CheckOutcome {
        resent: 0,
        dropped: 0,
        settled: Vec::new(),
    };
    for season in by_season(&rows).values() {
        let sport = season[0].sport;
        let season_pattern = patterns.is_some_and(|p| p.contains(&season[0].season_id));
        let backed = |e: &EpisodeWantState| match patterns {
            None => false,
            Some(p) if sport => p.contains(&e.id),
            Some(_) => season_pattern,
        };
        let unwatched: Vec<Uuid> = season
            .iter()
            .filter(|e| wants_now(e) && (still_unanswered(&e.want_status) || !backed(e)))
            .map(|e| e.id)
            .collect();
        outcome.resent +=
            usize::from(queue_season(pool, publisher, season, unwatched, false).await);
        if let Some(patterns) = patterns {
            if sport {
                for event in season {
                    if patterns.contains(&event.id) && !should_have_pattern(event) {
                        want_sync::drop_pattern(publisher, event.id.to_string()).await;
                        outcome.dropped += 1;
                    }
                }
            } else if season_pattern && !season.iter().any(|e| should_have_pattern(e)) {
                want_sync::drop_pattern(publisher, season[0].season_id.to_string()).await;
                outcome.dropped += 1;
            }
        }
        for episode in season {
            let unbacked = patterns.is_some()
                && episode.has_file
                && is_active(&episode.want_status)
                && episode.want_status != "wanted"
                && !backed(episode);
            let lost = episode.want_status == "imported" && !episode.has_file;
            if unbacked || lost {
                outcome.settled.push(episode.id);
            }
        }
    }
    tv_episodes::set_want_status_batch(pool, &outcome.settled, "none").await?;
    Ok(outcome)
}
