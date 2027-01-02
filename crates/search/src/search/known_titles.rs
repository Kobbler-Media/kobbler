//! The titles TMDB and Hardcover are known to have, in the library or not, as a search index
//! of their own. It is rebuilt beside the one in use and swapped in, so it is never half full.

use futures::future::try_join_all;
use kobbler_db::repositories::title_catalogue::{CatalogueTitle, RatedTitle};
use meilisearch_sdk::client::{Client, SwapIndexes};
use meilisearch_sdk::settings::{MinWordSizeForTypos, Settings, TypoToleranceSettings};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::Duration;

use super::backend::SearchError;
use super::indexes;

const NEXT: &str = "known_titles_next";

/// How well known a title is, in steps: fine enough to put the famous ones first, coarse
/// enough to leave the order among equals to how well they match.
const FAME_STEPS: f32 = 5.0;
/// What the best known title gains on one that matches as well.
const FAME_WEIGHT: f32 = 0.15;
/// Below this a title shares a word of several with the query, or only looks a little like it.
const WORST_MATCH: f32 = 0.4;
/// More than are shown, so that the best of them by match and fame together are among them.
const CANDIDATES: usize = 100;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KnownTitleDocument {
    id: String,
    #[serde(flatten)]
    title: CatalogueTitle,
    /// What it is called where it was made, if that differs.
    original_title: Option<String>,
    fame: f32,
    fame_step: u8,
}

impl From<RatedTitle> for KnownTitleDocument {
    fn from(rated: RatedTitle) -> Self {
        Self {
            id: format!("{}_{}", rated.title.media_type, rated.title.provider_id),
            title: rated.title,
            original_title: rated.original_title,
            fame: rated.fame,
            fame_step: (rated.fame * FAME_STEPS) as u8,
        }
    }
}

/// A title and how well it answers the query, on the scale of [`super::UnifiedSearchResponse::scores`].
#[derive(Debug, Clone)]
pub struct KnownTitle {
    pub title: CatalogueTitle,
    pub score: f32,
}

pub(super) fn settings(synonyms: HashMap<&str, Vec<&str>>) -> Settings {
    Settings::new()
        .with_searchable_attributes(["title", "original_title", "author"])
        .with_filterable_attributes(["media_type"])
        .with_ranking_rules([
            "words",
            "typo",
            "fame_step:desc",
            "proximity",
            "attributeRank",
            "wordPosition",
            "exactness",
            "fame:desc",
        ])
        .with_typo_tolerance(TypoToleranceSettings {
            min_word_size_for_typos: Some(MinWordSizeForTypos {
                one_typo: Some(4),
                two_typos: Some(8),
            }),
            ..Default::default()
        })
        .with_synonyms(synonyms)
        .with_non_separation_tokens(["&"])
}

/// The best `limit` of each medium, best first.
pub(super) async fn find(
    client: &Client,
    query: &str,
    media_types: &[String],
    limit: usize,
) -> Result<Vec<KnownTitle>, SearchError> {
    let index = client.index(indexes::KNOWN_TITLES);
    let found = try_join_all(media_types.iter().map(async |media| {
        let filter = format!("media_type = \"{media}\"");
        let found = index
            .search()
            .with_query(query)
            .with_filter(&filter)
            .with_limit(limit.max(CANDIDATES))
            .with_show_ranking_score(true)
            .execute::<KnownTitleDocument>()
            .await?;
        let mut titles: Vec<KnownTitle> = found
            .hits
            .into_iter()
            .filter_map(|hit| {
                let matched = hit.ranking_score? as f32;
                (matched >= WORST_MATCH).then_some(KnownTitle {
                    score: matched + FAME_WEIGHT * hit.result.fame,
                    title: hit.result.title,
                })
            })
            .collect();
        titles.sort_by(|a, b| b.score.total_cmp(&a.score));
        titles.truncate(limit);
        Ok::<_, SearchError>(titles)
    }))
    .await?;
    let mut titles: Vec<KnownTitle> = found.into_iter().flatten().collect();
    titles.sort_by(|a, b| b.score.total_cmp(&a.score));
    Ok(titles)
}

/// Not for two at once: both would build in the same place.
pub(super) async fn rebuild(
    client: &Client,
    docs: &[KnownTitleDocument],
    synonyms: HashMap<&str, Vec<&str>>,
) -> Result<(), SearchError> {
    client.delete_index(NEXT).await?;
    let next = client.index(NEXT);
    next.set_settings(&settings(synonyms)).await?;
    super::meili::upload_in_chunks(&next, docs).await?;
    let swapped = client
        .swap_indexes([&SwapIndexes {
            indexes: (indexes::KNOWN_TITLES.into(), NEXT.into()),
            rename: None,
        }])
        .await?
        .wait_for_completion(client, None, Some(Duration::from_secs(600)))
        .await?;
    if swapped.is_failure() {
        return Err(SearchError::Backend(format!(
            "Meilisearch could not swap in the known titles: {}",
            swapped.unwrap_failure()
        )));
    }
    client.delete_index(NEXT).await?;
    Ok(())
}
