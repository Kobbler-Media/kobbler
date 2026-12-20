use super::types::{EpisodeDetails, MovieResult, SeasonDetails, TvShowResult, VideoIdentifiers};
use kobbler_core::tv_numbering::{Numbered, match_episodes};
use std::collections::{HashMap, HashSet};
use time::macros::format_description;

/// Field name to the provider whose value wins it, ahead of priority order.
pub type FieldPicks = HashMap<String, String>;

pub const MOVIE_FIELDS: &[&str] = &[
    "title",
    "year",
    "runtime",
    "description",
    "poster_url",
    "backdrop_url",
    "rating",
    "genres",
    "network",
];
pub const TV_FIELDS: &[&str] = &[
    "title",
    "year",
    "runtime",
    "status",
    "description",
    "poster_url",
    "backdrop_url",
    "network",
    "rating",
    "genres",
];

pub trait Sourced {
    fn source(&self) -> &str;
    fn genre_list(&self) -> &[String];
}

impl Sourced for MovieResult {
    fn source(&self) -> &str {
        &self.provider
    }
    fn genre_list(&self) -> &[String] {
        &self.genres
    }
}

impl Sourced for TvShowResult {
    fn source(&self) -> &str {
        &self.provider
    }
    fn genre_list(&self) -> &[String] {
        &self.genres
    }
}

/// Rejects a pick for a field the merge doesn't know or a provider absent from `results`.
pub fn check_picks<T: Sourced>(
    picks: &FieldPicks,
    fields: &[&str],
    results: &[T],
) -> Result<(), String> {
    for (field, provider) in picks {
        if !fields.contains(&field.as_str()) {
            return Err(format!("Unknown field: {field}"));
        }
        if !results.iter().any(|r| r.source() == provider) {
            return Err(format!("No result from {provider} to pick {field} from"));
        }
    }
    Ok(())
}

/// `results` with the picked provider for `field` moved to the front, so it wins
/// when it has a value and priority order still fills the gap when it doesn't.
fn ordered<'a, T: Sourced>(results: &'a [T], picks: &FieldPicks, field: &str) -> Vec<&'a T> {
    match picks.get(field) {
        Some(p) => results
            .iter()
            .filter(|r| r.source() == p)
            .chain(results.iter().filter(|r| r.source() != p))
            .collect(),
        None => results.iter().collect(),
    }
}

/// A picked provider's genres replace the union, unless it has none.
fn pick_genres<T: Sourced>(results: &[T], picks: &FieldPicks) -> Vec<String> {
    if let Some(p) = picks.get("genres")
        && let Some(r) = results
            .iter()
            .find(|r| r.source() == p && !r.genre_list().is_empty())
    {
        return r.genre_list().to_vec();
    }
    merge_genres(&results.iter().map(|r| r.genre_list()).collect::<Vec<_>>())
}

/// Merge multiple movie results into one. Scalar fields come from the picked
/// provider, else the first result that has one; identifiers are unioned.
pub fn merge_movie_results(results: &[MovieResult], picks: &FieldPicks) -> Option<MovieResult> {
    if results.is_empty() {
        return None;
    }
    let by = |field: &str| ordered(results, picks, field);
    let rated = by("rating");

    Some(MovieResult {
        provider: "merged".to_string(),
        provider_id: results[0].provider_id.clone(),
        title: first_non_empty_str(by("title").into_iter().map(|r| &r.title)).unwrap_or_default(),
        year: first_some(by("year").iter().map(|r| r.year)),
        runtime: first_some(by("runtime").iter().map(|r| r.runtime)),
        description: first_some(by("description").iter().map(|r| r.description.as_ref())).cloned(),
        poster_url: first_some(by("poster_url").iter().map(|r| r.poster_url.as_ref())).cloned(),
        backdrop_url: first_some(by("backdrop_url").iter().map(|r| r.backdrop_url.as_ref()))
            .cloned(),
        rating: first_some(rated.iter().map(|r| r.rating)),
        rating_count: first_some(rated.iter().map(|r| r.rating_count)),
        identifiers: merge_identifiers(&results.iter().map(|r| &r.identifiers).collect::<Vec<_>>()),
        genres: pick_genres(results, picks),
        network: first_some(by("network").iter().map(|r| r.network.as_ref())).cloned(),
    })
}

/// Merge multiple TV show results into one; see [`merge_movie_results`].
pub fn merge_tv_results(results: &[TvShowResult], picks: &FieldPicks) -> Option<TvShowResult> {
    if results.is_empty() {
        return None;
    }
    let by = |field: &str| ordered(results, picks, field);
    let rated = by("rating");

    Some(TvShowResult {
        provider: "merged".to_string(),
        provider_id: results[0].provider_id.clone(),
        title: first_non_empty_str(by("title").into_iter().map(|r| &r.title)).unwrap_or_default(),
        year: first_some(by("year").iter().map(|r| r.year)),
        runtime: first_some(by("runtime").iter().map(|r| r.runtime)),
        status: first_some(by("status").iter().map(|r| r.status.as_ref())).cloned(),
        description: first_some(by("description").iter().map(|r| r.description.as_ref())).cloned(),
        poster_url: first_some(by("poster_url").iter().map(|r| r.poster_url.as_ref())).cloned(),
        backdrop_url: first_some(by("backdrop_url").iter().map(|r| r.backdrop_url.as_ref()))
            .cloned(),
        network: first_some(by("network").iter().map(|r| r.network.as_ref())).cloned(),
        rating: first_some(rated.iter().map(|r| r.rating)),
        rating_count: first_some(rated.iter().map(|r| r.rating_count)),
        identifiers: merge_identifiers(&results.iter().map(|r| &r.identifiers).collect::<Vec<_>>()),
        genres: pick_genres(results, picks),
    })
}

/// Merge season payloads from several providers, first one winning every
/// scalar it actually has.
///
/// The primary provider's numbering and ordering are canonical; a later provider
/// only ever fills gaps. That is what keeps a TMDB result — which has no air time
/// at all — from blanking the `air_time` TVMaze supplied.
///
/// Providers split seasons and episodes differently (a double premiere is one
/// TMDB episode and two TVMaze ones), so a secondary episode is matched to the
/// primary one with its number only when their air dates agree, else to the
/// one that aired that day. One that matches neither is added only when it airs
/// after everything the primary lists, as an episode the primary hasn't caught up on.
pub fn merge_season_details(results: &[SeasonDetails]) -> SeasonDetails {
    let primary = results
        .first()
        .expect("merge_season_details needs at least one result");

    let mut episodes: Vec<EpisodeDetails> = primary.episodes.clone();
    for other in &results[1..] {
        let canonical: Vec<Numbered> = episodes.iter().map(numbered).collect();
        let last_aired = canonical.iter().filter_map(|e| e.aired).max();
        let foreign: Vec<Numbered> = other.episodes.iter().map(numbered).collect();
        for ((ep, f), found) in other
            .episodes
            .iter()
            .zip(&foreign)
            .zip(match_episodes(&foreign, &canonical))
        {
            match found {
                Some(i) => fill_episode_gaps(&mut episodes[i], ep),
                None if canonical.iter().all(|c| c.episode != f.episode)
                    && f.aired
                        .is_none_or(|d| last_aired.is_none_or(|last| d > last)) =>
                {
                    episodes.push(ep.clone());
                }
                None => {}
            }
        }
    }

    SeasonDetails {
        provider: primary.provider.clone(),
        show_id: primary.show_id.clone(),
        season_number: primary.season_number,
        title: first_some(results.iter().map(|r| r.title.as_ref())).cloned(),
        air_date: first_some(results.iter().map(|r| r.air_date.as_ref())).cloned(),
        description: first_some(results.iter().map(|r| r.description.as_ref())).cloned(),
        poster_url: first_some(results.iter().map(|r| r.poster_url.as_ref())).cloned(),
        episodes,
    }
}

fn numbered(ep: &EpisodeDetails) -> Numbered {
    let aired = ep.air_date.as_deref().and_then(|d| {
        time::Date::parse(d.get(..10)?, format_description!("[year]-[month]-[day]")).ok()
    });
    Numbered {
        season: 0,
        episode: ep.episode_number as i32,
        aired,
    }
}

fn fill_episode_gaps(target: &mut EpisodeDetails, other: &EpisodeDetails) {
    if target.title.is_none() {
        target.title = other.title.clone();
    }
    if target.air_date.is_none() {
        target.air_date = other.air_date.clone();
    }
    if target.air_time.is_none() {
        target.air_time = other.air_time.clone();
    }
    if target.runtime.is_none() {
        target.runtime = other.runtime;
    }
    if target.still_url.is_none() {
        target.still_url = other.still_url.clone();
    }
    if target.description.is_none() {
        target.description = other.description.clone();
    }
    if target.country.is_none() {
        target.country = other.country.clone();
    }
    if target.credits.is_none() {
        target.credits = other.credits.clone();
    }
}

fn merge_identifiers(all: &[&VideoIdentifiers]) -> VideoIdentifiers {
    VideoIdentifiers {
        tmdb_id: first_some(all.iter().map(|i| i.tmdb_id.as_ref())).cloned(),
        imdb_id: first_some(all.iter().map(|i| i.imdb_id.as_ref())).cloned(),
        tvmaze_id: first_some(all.iter().map(|i| i.tvmaze_id.as_ref())).cloned(),
        tvdb_id: first_some(all.iter().map(|i| i.tvdb_id.as_ref())).cloned(),
    }
}

fn merge_genres(all: &[&[String]]) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut result = Vec::new();
    for genres in all {
        for genre in *genres {
            let key = genre.to_lowercase();
            if seen.insert(key) {
                result.push(genre.clone());
            }
        }
    }
    result
}

fn first_some<T: Copy>(mut iter: impl Iterator<Item = Option<T>>) -> Option<T> {
    iter.find_map(|v| v)
}

fn first_non_empty_str<'a>(mut iter: impl Iterator<Item = &'a String>) -> Option<String> {
    iter.find(|s| !s.is_empty()).cloned()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn movie(provider: &str) -> MovieResult {
        MovieResult {
            provider: provider.to_string(),
            provider_id: format!("{provider}-123"),
            title: String::new(),
            year: None,
            description: None,
            poster_url: None,
            backdrop_url: None,
            rating: None,
            rating_count: None,
            identifiers: VideoIdentifiers::default(),
            genres: vec![],
            network: None,
            runtime: None,
        }
    }

    fn tv(provider: &str) -> TvShowResult {
        TvShowResult {
            provider: provider.to_string(),
            provider_id: format!("{provider}-456"),
            title: String::new(),
            year: None,
            status: None,
            description: None,
            poster_url: None,
            backdrop_url: None,
            network: None,
            rating: None,
            rating_count: None,
            identifiers: VideoIdentifiers::default(),
            genres: vec![],
            runtime: None,
        }
    }

    #[test]
    fn empty_returns_none() {
        assert!(merge_movie_results(&[], &FieldPicks::new()).is_none());
        assert!(merge_tv_results(&[], &FieldPicks::new()).is_none());
    }

    #[test]
    fn scalar_fields_use_first_non_none() {
        let mut a = movie("tmdb");
        a.title = "The Matrix".to_string();
        a.year = None;
        a.rating = Some(4.35);

        let mut b = movie("omdb");
        b.title = "The Matrix (1999)".to_string();
        b.year = Some(1999);
        b.rating = Some(4.5);
        b.rating_count = Some(50000);

        let merged = merge_movie_results(&[a, b], &FieldPicks::new()).unwrap();
        assert_eq!(merged.provider, "merged");
        assert_eq!(merged.title, "The Matrix");
        assert_eq!(merged.year, Some(1999));
        assert_eq!(merged.rating, Some(4.35));
        assert_eq!(merged.rating_count, Some(50000));
    }

    #[test]
    fn identifiers_are_unioned() {
        let mut a = movie("tmdb");
        a.identifiers.tmdb_id = Some("550".to_string());

        let mut b = movie("omdb");
        b.identifiers.imdb_id = Some("tt0137523".to_string());

        let merged = merge_movie_results(&[a, b], &FieldPicks::new()).unwrap();
        assert_eq!(merged.identifiers.tmdb_id.as_deref(), Some("550"));
        assert_eq!(merged.identifiers.imdb_id.as_deref(), Some("tt0137523"));
    }

    #[test]
    fn genres_dedup_case_insensitive() {
        let mut a = movie("tmdb");
        a.genres = vec!["Action".to_string(), "Sci-Fi".to_string()];

        let mut b = movie("omdb");
        b.genres = vec!["action".to_string(), "Drama".to_string()];

        let merged = merge_movie_results(&[a, b], &FieldPicks::new()).unwrap();
        assert_eq!(merged.genres, vec!["Action", "Sci-Fi", "Drama"]);
    }

    fn ep(number: u32, air_date: Option<&str>, air_time: Option<&str>) -> EpisodeDetails {
        EpisodeDetails {
            episode_number: number,
            title: None,
            air_date: air_date.map(str::to_string),
            air_time: air_time.map(str::to_string),
            runtime: None,
            still_url: None,
            description: None,
            provider_id: None,
            country: None,
            credits: None,
            rating: None,
            rating_count: None,
            sport: None,
        }
    }

    fn season(provider: &str, episodes: Vec<EpisodeDetails>) -> SeasonDetails {
        SeasonDetails {
            provider: provider.to_string(),
            show_id: "1396".to_string(),
            season_number: 24,
            title: None,
            air_date: None,
            description: None,
            poster_url: None,
            episodes,
        }
    }

    #[test]
    fn tmdb_first_does_not_blank_a_tvmaze_airstamp() {
        let tmdb = season("tmdb", vec![ep(7, Some("2026-09-04"), None)]);
        let tvmaze = season(
            "tvmaze",
            vec![ep(7, Some("2026-09-04"), Some("2026-09-04T21:00:00-04:00"))],
        );

        let merged = merge_season_details(&[tmdb, tvmaze]);
        assert_eq!(merged.provider, "tmdb");
        assert_eq!(merged.episodes.len(), 1);
        assert_eq!(
            merged.episodes[0].air_time.as_deref(),
            Some("2026-09-04T21:00:00-04:00")
        );
    }

    #[test]
    fn day_only_stays_distinguishable_from_day_and_time() {
        let tmdb = season("tmdb", vec![ep(7, Some("2026-09-04"), None)]);

        let alone = merge_season_details(std::slice::from_ref(&tmdb));
        assert_eq!(alone.episodes[0].air_date.as_deref(), Some("2026-09-04"));
        assert_eq!(
            alone.episodes[0].air_time, None,
            "no provider knew a time, so none may be invented"
        );

        let with_tvmaze = merge_season_details(&[
            tmdb,
            season("tvmaze", vec![ep(7, Some("2026-09-04"), None)]),
        ]);
        assert_eq!(with_tvmaze.episodes[0].air_time, None);
    }

    #[test]
    fn secondary_only_fills_gaps_and_adds_missing_episodes() {
        let primary = season(
            "tmdb",
            vec![ep(1, Some("2026-09-04"), Some("2026-09-04T20:00:00Z"))],
        );
        let secondary = season(
            "tvmaze",
            vec![
                ep(1, Some("1999-01-01"), Some("1999-01-01T00:00:00Z")),
                ep(2, Some("2026-09-11"), Some("2026-09-11T21:00:00-04:00")),
            ],
        );

        let merged = merge_season_details(&[primary, secondary]);
        assert_eq!(merged.episodes.len(), 2);
        assert_eq!(merged.episodes[0].air_date.as_deref(), Some("2026-09-04"));
        assert_eq!(
            merged.episodes[0].air_time.as_deref(),
            Some("2026-09-04T20:00:00Z")
        );
        assert_eq!(merged.episodes[1].episode_number, 2);
        assert_eq!(
            merged.episodes[1].air_time.as_deref(),
            Some("2026-09-11T21:00:00-04:00")
        );
    }

    fn titled(number: u32, air_date: &str, title: &str) -> EpisodeDetails {
        EpisodeDetails {
            title: Some(title.to_string()),
            ..ep(
                number,
                Some(air_date),
                Some(&format!("{air_date}T21:00:00-04:00")),
            )
        }
    }

    #[test]
    fn a_secondary_numbered_differently_lands_on_the_episode_that_aired_that_day() {
        // TMDB counts the double-length premiere as one episode, TVMaze as two.
        let tmdb = season(
            "tmdb",
            vec![
                ep(1, Some("2026-01-05"), None),
                ep(2, Some("2026-01-12"), None),
            ],
        );
        let tvmaze = season(
            "tvmaze",
            vec![
                titled(1, "2026-01-05", "Pilot, Part 1"),
                titled(2, "2026-01-05", "Pilot, Part 2"),
                titled(3, "2026-01-12", "The Second Week"),
            ],
        );

        let merged = merge_season_details(&[tmdb, tvmaze]);
        let got: Vec<_> = merged
            .episodes
            .iter()
            .map(|e| (e.episode_number, e.title.as_deref(), e.air_time.as_deref()))
            .collect();
        assert_eq!(
            got,
            vec![
                (1, Some("Pilot, Part 1"), Some("2026-01-05T21:00:00-04:00")),
                (
                    2,
                    Some("The Second Week"),
                    Some("2026-01-12T21:00:00-04:00")
                ),
            ],
            "matched by air date, and TVMaze's extra number adds no episode"
        );
    }

    #[test]
    fn a_secondary_season_from_another_year_fills_nothing() {
        // TVMaze splits the show's seasons differently: its season 2 aired a year
        // before TMDB's season 2.
        let tmdb = season("tmdb", vec![ep(1, Some("2026-03-01"), None)]);
        let tvmaze = season(
            "tvmaze",
            vec![
                titled(1, "2025-03-01", "Wrong Year"),
                titled(2, "2025-03-08", "Also Wrong"),
            ],
        );

        let merged = merge_season_details(&[tmdb, tvmaze]);
        assert_eq!(merged.episodes.len(), 1);
        assert_eq!(merged.episodes[0].title, None);
        assert_eq!(merged.episodes[0].air_time, None);
    }

    #[test]
    fn a_day_apart_across_time_zones_still_matches_by_number() {
        let tmdb = season("tmdb", vec![ep(4, Some("2026-02-02"), None)]);
        let tvmaze = season("tvmaze", vec![titled(4, "2026-02-01", "Late Show")]);

        let merged = merge_season_details(&[tmdb, tvmaze]);
        assert_eq!(merged.episodes[0].title.as_deref(), Some("Late Show"));
    }

    #[test]
    fn undated_episodes_still_match_by_number() {
        let tmdb = season("tmdb", vec![ep(3, None, None)]);
        let tvmaze = season("tvmaze", vec![titled(3, "2026-02-01", "Dated Later")]);

        let merged = merge_season_details(&[tmdb, tvmaze]);
        assert_eq!(merged.episodes[0].air_date.as_deref(), Some("2026-02-01"));
    }

    #[test]
    fn tv_merge_works() {
        let mut a = tv("tmdb");
        a.title = "Breaking Bad".to_string();
        a.identifiers.tmdb_id = Some("1396".to_string());
        a.genres = vec!["Drama".to_string()];

        let mut b = tv("tvmaze");
        b.title = "Breaking Bad".to_string();
        b.network = Some("AMC".to_string());
        b.identifiers.tvmaze_id = Some("169".to_string());
        b.genres = vec!["drama".to_string(), "Crime".to_string()];
        b.rating_count = Some(10000);

        let merged = merge_tv_results(&[a, b], &FieldPicks::new()).unwrap();
        assert_eq!(merged.provider, "merged");
        assert_eq!(merged.network.as_deref(), Some("AMC"));
        assert_eq!(merged.identifiers.tmdb_id.as_deref(), Some("1396"));
        assert_eq!(merged.identifiers.tvmaze_id.as_deref(), Some("169"));
        assert_eq!(merged.genres, vec!["Drama", "Crime"]);
        assert_eq!(merged.rating_count, Some(10000));
    }
}
