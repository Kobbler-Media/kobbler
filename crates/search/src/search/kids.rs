//! Search hits a Kids profile may see.

use crate::search::{SearchHit, UnifiedSearchResponse};
use kobbler_db::kids::{allowed_movie_ids, allowed_show_ids};
use sqlx::PgPool;
use uuid::Uuid;

/// Drops every hit a Kids profile may not open: movies and shows (and their seasons and
/// episodes) by the rule, and live channels and guide entries outright.
pub async fn filter_search(
    pool: &PgPool,
    response: &mut UnifiedSearchResponse,
) -> sqlx::Result<()> {
    let hits = response.top_hits.iter().chain(response.remaining.iter());
    let parse = |id: &str| Uuid::parse_str(id).ok();
    let mut movie_ids = Vec::new();
    let mut show_ids = Vec::new();
    for hit in hits {
        match hit {
            SearchHit::Movie(m) => movie_ids.extend(parse(&m.id)),
            SearchHit::TvShow(s) => show_ids.extend(parse(&s.id)),
            SearchHit::TvSeason(s) => show_ids.extend(parse(&s.show_id)),
            SearchHit::TvEpisode(e) => show_ids.extend(parse(&e.show_id)),
            _ => {}
        }
    }
    let movies = allowed_movie_ids(pool, &movie_ids).await?;
    let shows = allowed_show_ids(pool, &show_ids).await?;
    let keep = |hit: &SearchHit| match hit {
        SearchHit::Movie(m) => parse(&m.id).is_some_and(|id| movies.contains(&id)),
        SearchHit::TvShow(s) => parse(&s.id).is_some_and(|id| shows.contains(&id)),
        SearchHit::TvSeason(s) => parse(&s.show_id).is_some_and(|id| shows.contains(&id)),
        SearchHit::TvEpisode(e) => parse(&e.show_id).is_some_and(|id| shows.contains(&id)),
        SearchHit::IptvChannel(_)
        | SearchHit::IptvEpg(_)
        | SearchHit::LivetvChannel(_)
        | SearchHit::LivetvGuide(_) => false,
        _ => true,
    };
    response.top_hits.retain(keep);
    response.remaining.retain(keep);
    // Counted before the rule, so they would give away what it hides.
    response.totals.clear();
    Ok(())
}
