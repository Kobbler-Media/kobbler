//! What search leaves out for someone who does not see every section.

use super::{SearchHit, UnifiedSearchResponse, indexes};
use kobbler_core::sections::{Section, SectionSet};
use kobbler_db::repositories::tv_shows;
use sqlx::PgPool;
use uuid::Uuid;

const READING: SectionSet = SectionSet::of(&[Section::Books, Section::Audiobooks]);
const SHOWS: SectionSet = SectionSet::of(&[Section::Tv, Section::Sports]);

/// The sections an index holds things of; `None` when it belongs to no section.
fn index_sections(index: &str) -> Option<SectionSet> {
    match index {
        indexes::BOOKS | indexes::AUTHORS | indexes::SERIES | indexes::GENRES => Some(READING),
        indexes::MOVIES => Some(SectionSet::of(&[Section::Movies])),
        indexes::TV_SHOWS | indexes::TV_SEASONS | indexes::TV_EPISODES => Some(SHOWS),
        indexes::PEOPLE => Some(SectionSet::of(&[Section::Movies, Section::Tv])),
        indexes::IPTV_CHANNELS => Some(SectionSet::of(&[Section::Iptv])),
        indexes::LIVETV_CHANNELS => Some(SectionSet::of(&[Section::Livetv])),
        _ => None,
    }
}

pub fn sees_index(sections: SectionSet, index: &str) -> bool {
    index_sections(index).is_none_or(|own| own.meets(sections))
}

fn sees_page(sections: SectionSet, on: SectionSet, page_id: &str) -> bool {
    let own = match page_id {
        "library" | "series" | "authors" | "shelves" | "wanted" | "ingest" => READING,
        // Settings stay for as long as the server has the section.
        "devices" | "proxy" | "kobo-proxy" => return on.has(Section::Books),
        "movies" => SectionSet::of(&[Section::Movies]),
        "tv" => SectionSet::of(&[Section::Tv]),
        "sports" => SectionSet::of(&[Section::Sports]),
        "people" | "discover" => SectionSet::of(&[Section::Movies, Section::Tv]),
        id if id.starts_with("iptv") => SectionSet::of(&[Section::Iptv]),
        id if id.starts_with("livetv") => SectionSet::of(&[Section::Livetv]),
        _ => return true,
    };
    own.meets(sections)
}

/// Books someone who sees only one of the two formats is shown: all but those that exist
/// only in the other.
pub fn book_filter(sections: SectionSet) -> Option<&'static str> {
    match (
        sections.has(Section::Books),
        sections.has(Section::Audiobooks),
    ) {
        (true, false) => Some("NOT (has_audiobook = true AND has_ebook = false)"),
        (false, true) => Some("NOT (has_ebook = true AND has_audiobook = false)"),
        _ => None,
    }
}

/// Drops the hits an index filter cannot tell apart: pages, and sport among the shows.
/// `sections` are the ones this person sees, `on` the ones the server has.
pub async fn filter_search(
    pool: &PgPool,
    sections: SectionSet,
    on: SectionSet,
    response: &mut UnifiedSearchResponse,
) -> sqlx::Result<()> {
    if sections == SectionSet::ALL {
        return Ok(());
    }
    let one_kind_of_show = sections.has(Section::Tv) != sections.has(Section::Sports);
    let mut sport = std::collections::HashSet::new();
    if one_kind_of_show {
        let show_ids: Vec<Uuid> = response
            .top_hits
            .iter()
            .chain(&response.remaining)
            .filter_map(|hit| match hit {
                SearchHit::TvSeason(s) => Uuid::parse_str(&s.show_id).ok(),
                SearchHit::TvEpisode(e) => Uuid::parse_str(&e.show_id).ok(),
                _ => None,
            })
            .collect();
        if !show_ids.is_empty() {
            sport = tv_shows::sport_ids(pool, &show_ids).await?;
        }
        // Counted over both kinds of show.
        for kind in ["tv_show", "tv_season", "tv_episode"] {
            response.totals.remove(kind);
        }
    }
    let show_seen = |show_id: &str| {
        let is_sport = Uuid::parse_str(show_id).is_ok_and(|id| sport.contains(&id));
        sections.has_title(if is_sport { "sport" } else { "tv" })
    };
    let keep = |hit: &SearchHit| match hit {
        SearchHit::Page(p) => sees_page(sections, on, &p.id),
        SearchHit::TvShow(s) => sections.has_title(&s.kind),
        SearchHit::TvSeason(s) => show_seen(&s.show_id),
        SearchHit::TvEpisode(e) => show_seen(&e.show_id),
        _ => true,
    };
    response.top_hits.retain(keep);
    response.remaining.retain(keep);
    Ok(())
}
