//! Which recurring jobs only serve sections, so that turning those off stops the work. Jobs that
//! finish something already under way (a recording, an import) are never listed here.

use kobbler_core::sections::{Section, SectionSet};
use serde_json::{Value, json};

const READING: &[Section] = &[Section::Books, Section::Audiobooks];
const SCREEN: &[Section] = &[Section::Movies, Section::Tv];
const VIDEO: &[Section] = &[Section::Movies, Section::Tv, Section::Sports];

fn sections_for(job_type: &str) -> Option<&'static [Section]> {
    Some(match job_type {
        "author_sync_check"
        | "series_sync_check"
        | "book_want_check"
        | "hardcover_pull"
        | "hardcover_reconcile"
        | "hardcover_titles_sync" => READING,
        "kepub_check" => &[Section::Books],
        "transcribe_backfill" => &[Section::Audiobooks],
        "movie_want_check" | "film_release_watch" => &[Section::Movies],
        "tv_monitor" | "debrid_new_episode_watch" => &[Section::Tv],
        "episode_want_check" => &[Section::Tv, Section::Sports],
        "sports_monitor" => &[Section::Sports],
        "discover_sync" | "tmdb_titles_sync" | "person_sync_check" | "stremio_sync" => SCREEN,
        "media_analyze_backfill" | "keyframe_backfill" | "forced_subtitle_check" | "plex_sync" => {
            VIDEO
        }
        "livetv_guide_sync"
        | "livetv_scan"
        | "livetv_recording_scheduler"
        | "livetv_affinity"
        | "livetv_retention" => &[Section::Livetv],
        "iptv_sync_check"
        | "iptv_health_check"
        | "iptv_org_refresh"
        | "iptv_recording_scheduler"
        | "iptv_epg_cleanup" => &[Section::Iptv],
        "live_guide_art" => &[Section::Livetv, Section::Iptv],
        _ => return None,
    })
}

/// The result to report instead of running the job, when every section it serves is off.
pub fn skipped(job_type: &str, disabled: SectionSet) -> Option<Value> {
    let serves = sections_for(job_type)?;
    let on = SectionSet::ALL.without(disabled);
    (!on.any(serves)).then(|| json!({ "skipped": "section is turned off", "sections": serves }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_job_is_skipped_only_when_everything_it_serves_is_off() {
        let off = |sections: &[Section]| SectionSet::of(sections);
        for (job, disabled, skips) in [
            ("livetv_guide_sync", off(&[Section::Livetv]), true),
            ("livetv_guide_sync", off(&[Section::Iptv]), false),
            ("book_want_check", off(&[Section::Books]), false),
            ("book_want_check", off(READING), true),
            ("episode_want_check", off(&[Section::Tv]), false),
            ("discover_sync", off(SCREEN), true),
            ("kobload_ingest", SectionSet::ALL, false),
            ("livetv_record", SectionSet::ALL, false),
            ("iptv_record", SectionSet::ALL, false),
        ] {
            assert_eq!(skipped(job, disabled).is_some(), skips, "{job}");
        }
    }
}
