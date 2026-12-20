//! Where a sport file in a media folder belongs: its league, season and event.

use nats_jobs::Publisher;
use serde_json::{Value, json};
use sqlx::PgPool;
use tracing::warn;
use uuid::Uuid;

use crate::sport_want::episode_match::match_sport_episode;
use kobbler_db::queue::{self, JobContext};
use kobbler_db::repositories::media_root_files::MediaRootFileRow;
use kobbler_db::repositories::{tv_episodes, tv_seasons, tv_shows};
use kobbler_metadata::media_interpreter::InterpretResult;

const LEAGUE_PROVIDER: &str = "thesportsdb";

/// What a file's name, folders and sidecar say about the event in it.
pub struct Reading {
    pub season_year: u32,
    round: Option<u32>,
    session: Option<String>,
    event_title: Option<String>,
    /// The file's name without its extension.
    name: String,
}

impl Reading {
    pub fn of(file: &MediaRootFileRow) -> Result<Self, String> {
        let interp: Option<InterpretResult> = file
            .interpretation
            .as_ref()
            .and_then(|v| serde_json::from_value(v.clone()).ok());
        let sport = interp
            .as_ref()
            .and_then(|i| i.raw.as_ref())
            .and_then(|r| r.media.as_sport());
        let sidecar = file.sidecar_metadata.as_ref();
        let season_year = interp
            .as_ref()
            .and_then(|i| i.season.or(i.show_year))
            .or_else(|| sport.and_then(|s| s.year))
            .or_else(|| {
                sidecar
                    .and_then(|s| s.pointer("/video/season"))
                    .and_then(Value::as_u64)
                    .map(|v| v as u32)
            })
            .or_else(|| year_in_path(&file.file_path))
            .ok_or_else(|| {
                format!(
                    "{} doesn't say which season it is from. Put the year in its name or folder.",
                    file.file_name
                )
            })?;
        Ok(Self {
            season_year,
            round: sport.and_then(|s| s.round),
            session: sport.and_then(|s| s.session_type.clone()),
            event_title: sport.and_then(|s| s.event_title.clone()).or_else(|| {
                sidecar
                    .and_then(|s| s.get("title"))
                    .and_then(Value::as_str)
                    .map(str::to_string)
            }),
            name: std::path::Path::new(&file.file_name)
                .file_stem()
                .map_or_else(String::new, |s| s.to_string_lossy().into_owned()),
        })
    }
}

/// The year nearest the file's own name, standing as a word of its own.
fn year_in_path(path: &str) -> Option<u32> {
    path.rsplit('/').find_map(|part| {
        part.split(|c: char| !c.is_ascii_alphanumeric())
            .filter(|word| word.len() == 4)
            .filter_map(|word| word.parse().ok())
            .find(|year| (1900..2100).contains(year))
    })
}

/// Leagues keep their provider's id under its bare name, which is what fetches their events.
pub async fn find_or_create_league(
    pool: &PgPool,
    candidate: &Value,
    title: &str,
) -> Result<Uuid, String> {
    let provider = candidate["provider"].as_str().unwrap_or(LEAGUE_PROVIDER);
    let provider_id = match &candidate["provider_id"] {
        Value::String(id) => id.clone(),
        Value::Number(id) => id.to_string(),
        _ => return Err("The match has no league id".to_string()),
    };
    if let Some(league) = tv_shows::get_by_identifier(pool, provider, &provider_id)
        .await
        .map_err(|e| e.to_string())?
    {
        return Ok(league.id);
    }
    tv_shows::create(
        pool,
        tv_shows::TvShowInput {
            title: title.to_string(),
            identifiers: Some(json!({ provider: provider_id })),
            content_category: Some("sport".to_string()),
            ..Default::default()
        },
    )
    .await
    .map_err(|e| e.to_string())
}

/// Queues the league's seasons and events to be fetched, which also indexes it for search.
pub async fn load_events(pool: &PgPool, nats: &Publisher, league: Uuid, title: &str) {
    const JOB: &str = "sports_league_enrich";
    if queue::has_active_job(pool, JOB, "league_id", &league.to_string())
        .await
        .unwrap_or(false)
    {
        return;
    }
    let display = queue::fetch_job_display(pool, "tv_show", league).await;
    let context = JobContext::for_entity("tv_show", league, format!("Enriching '{title}'"))
        .with_display_opt(display);
    if let Err(e) = queue::enqueue(pool, nats, JOB, json!({ "league_id": league }), context).await {
        warn!(%league, error = %e, "Failed to queue the league's events");
    }
}

pub async fn season(pool: &PgPool, league: Uuid, year: u32) -> Result<Uuid, String> {
    tv_seasons::upsert(
        pool,
        tv_seasons::SeasonInput {
            show_id: league,
            season_identifier: year.to_string(),
            season_sort_order: year as i32,
            title: Some(year.to_string()),
            description: None,
            images: None,
            air_date: None,
            episode_count: None,
            is_special: false,
            auto_want_mode: "inherit".to_string(),
        },
    )
    .await
    .map_err(|e| e.to_string())
}

/// One of the season's `events`, or a new one, which is added to them.
pub async fn find_or_create_event(
    pool: &PgPool,
    season_id: Uuid,
    read: &Reading,
    events: &mut Vec<tv_episodes::EpisodeRow>,
) -> Result<Uuid, String> {
    if let Some(id) = match_sport_episode(
        read.round,
        read.session.as_deref(),
        read.event_title.as_deref(),
        events,
    ) {
        return Ok(id);
    }
    let held = |identifier: &str| events.iter().find(|e| e.episode_identifier == identifier);
    let by_round = read
        .round
        .map(|r| r * 1000)
        .filter(|order| held(&order.to_string()).is_none());
    // Another file of the same name is another copy of the same event.
    if by_round.is_none()
        && let Some(event) = held(&read.name)
    {
        return Ok(event.id);
    }
    let last = events.iter().map(|e| e.episode_sort_order).max();
    let title = read
        .event_title
        .clone()
        .or_else(|| by_round.map(|order| format!("Round {}", order / 1000)))
        .unwrap_or_else(|| read.name.clone());
    let id = tv_episodes::create(
        pool,
        tv_episodes::EpisodeInput {
            season_id,
            episode_identifier: by_round.map_or_else(|| read.name.clone(), |o| o.to_string()),
            episode_sort_order: by_round.map_or(last.unwrap_or(0) + 1, |o| o as i32),
            title: Some(title),
            description: None,
            images: None,
            air_date: None,
            air_time: None,
            runtime: None,
            identifiers: json!({}),
            country: None,
        },
    )
    .await
    .map_err(|e| format!("Failed to create episode: {e}"))?;
    *events = tv_episodes::list_by_season(pool, season_id)
        .await
        .map_err(|e| format!("Failed to list episodes: {e}"))?;
    Ok(id)
}

#[cfg(test)]
mod tests {
    use super::year_in_path;

    #[test]
    fn a_year_is_read_from_the_name_then_the_folders() {
        for (path, year) in [
            ("/sport/F1.2024.Monaco.1920x1080.mkv", Some(2024)),
            ("/sport/F1 2023/Monaco 2024.mkv", Some(2024)),
            ("/sport/F1/2025/Monaco/Race.mkv", Some(2025)),
            ("/sport/2025-26/Arsenal v Spurs.mkv", Some(2025)),
            ("/sport/F1/Monaco 1920x1080 2160p.mkv", None),
            ("/sport/a82019f/Race 1080.mkv", None),
        ] {
            assert_eq!(year_in_path(path), year, "{path}");
        }
    }
}
