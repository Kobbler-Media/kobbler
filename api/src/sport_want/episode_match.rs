//! Finds the episode a sports recording belongs to.

use kobbler_db::repositories::tv_episodes;
use uuid::Uuid;

/// Match a sport file to an episode using multiple strategies.
///
/// Supports:
/// - Motorsport files (round + session_type): match by round range + session fuzzy match
/// - Team sport files (event_title with "vs"/"v"): fuzzy match across season
/// - Fallback: if only one episode in a round, auto-match
pub fn match_sport_episode(
    round: Option<u32>,
    session_type: Option<&str>,
    event_title: Option<&str>,
    episodes: &[tv_episodes::EpisodeRow],
) -> Option<Uuid> {
    // Strategy 1: Motorsport — round + session matching
    if let (Some(round), Some(session)) = (round, session_type) {
        let session_lower = session.to_lowercase();

        // Resolve session aliases
        let canonical_session = SESSION_ALIASES
            .iter()
            .find(|(alias, _)| *alias == session_lower)
            .map(|(_, full)| *full)
            .unwrap_or(&session_lower);

        // Filter episodes to target round — check both new (R*1000) and old (R*100) formats
        let round_episodes: Vec<&tv_episodes::EpisodeRow> = episodes
            .iter()
            .filter(|e| {
                let order = e.episode_sort_order as u32;
                // New format: round * 1000 .. round * 1000 + 999
                let new_start = round * 1000;
                let new_end = new_start + 999;
                // Old format: round * 100 .. round * 100 + 99
                let old_start = round * 100;
                let old_end = old_start + 99;
                (order >= new_start && order <= new_end) || (order >= old_start && order <= old_end)
            })
            .collect();

        // Try to match session against episode title (prefer exact suffix over containment)
        // Pass 1: exact suffix — prefer shortest title so "Race" matches "Thailand Race" not "Thailand Sprint Race"
        if let Some(ep) = round_episodes
            .iter()
            .filter(|e| {
                let ep_title = e.title.as_deref().unwrap_or("").to_lowercase();
                ep_title.ends_with(canonical_session)
                    || ep_title.ends_with(session_lower.as_str())
                    || e.episode_identifier
                        .to_lowercase()
                        .ends_with(session_lower.as_str())
            })
            .min_by_key(|e| e.title.as_deref().unwrap_or("").len())
        {
            return Some(ep.id);
        }
        // Pass 2: containment fallback for unusual title formats
        if let Some(ep) = round_episodes.iter().find(|e| {
            let ep_title = e.title.as_deref().unwrap_or("").to_lowercase();
            ep_title.contains(canonical_session)
                || ep_title.contains(&session_lower)
                || e.episode_identifier.to_lowercase().contains(&session_lower)
        }) {
            return Some(ep.id);
        }

        // Fallback: if only one episode in the round, auto-match
        if round_episodes.len() == 1 {
            return Some(round_episodes[0].id);
        }
    }

    // Strategy 2: Team sport — event_title fuzzy match
    if let Some(title) = event_title {
        let title_lower = title.to_lowercase();

        // Direct match: episode title contains the event title
        if let Some(ep) = episodes.iter().find(|e| {
            e.title
                .as_deref()
                .map(|t| t.to_lowercase() == title_lower)
                .unwrap_or(false)
        }) {
            return Some(ep.id);
        }

        // Partial match: episode title contains key parts of event title
        if let Some(ep) = episodes.iter().find(|e| {
            let ep_title = e.title.as_deref().unwrap_or("").to_lowercase();
            // For "Arsenal vs Chelsea", check if episode contains both team names
            if title_lower.contains(" vs ") || title_lower.contains(" v ") {
                let parts: Vec<&str> = title_lower
                    .split([' '])
                    .filter(|p| *p != "vs" && *p != "v" && !p.is_empty())
                    .collect();
                parts.iter().all(|part| ep_title.contains(part))
            } else {
                ep_title.contains(&title_lower)
            }
        }) {
            return Some(ep.id);
        }
    }

    // Strategy 3: Round-only fallback (e.g., combat sports with round = event number)
    if let Some(round) = round {
        let round_episodes: Vec<&tv_episodes::EpisodeRow> = episodes
            .iter()
            .filter(|e| {
                let order = e.episode_sort_order as u32;
                let new_start = round * 1000;
                let new_end = new_start + 999;
                let old_start = round * 100;
                let old_end = old_start + 99;
                (order >= new_start && order <= new_end) || (order >= old_start && order <= old_end)
            })
            .collect();
        if round_episodes.len() == 1 {
            return Some(round_episodes[0].id);
        }
    }

    None
}

/// Session alias map for fuzzy matching sport files to episodes.
/// Maps abbreviated session names to their full TheSportsDB equivalents.
pub const SESSION_ALIASES: &[(&str, &str)] = &[
    ("fp1", "free practice 1"),
    ("fp2", "free practice 2"),
    ("fp3", "free practice 3"),
    ("fp", "free practice"),
    ("q1", "qualifying 1"),
    ("q2", "qualifying 2"),
    ("q", "qualifying"),
    ("qual", "qualifying"),
    ("sprint race", "sprint race"),
    ("warmup", "warm up"),
    ("warm-up", "warm up"),
];
