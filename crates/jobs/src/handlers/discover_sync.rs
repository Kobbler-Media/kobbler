//! Background job that syncs trending/popular content from TMDB
//! into the metadata cache for the Discover page.

use async_trait::async_trait;
use kobbler_search::discover_items::{
    DISCOVER_PROVIDER, DiscoverItem, DiscoverSection, movie_to_discover_item, tv_to_discover_item,
};
use kobbler_search::new_releases;
use serde_json::{Value, json};
use sqlx::PgPool;
use time::OffsetDateTime;
use tokio_util::sync::CancellationToken;
use tracing::{info, warn};
use uuid::Uuid;

use kobbler_core::runtime_config::RuntimeConfigManager;
use kobbler_db::queue::JobResult;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::repositories::{metadata_cache, video_metadata_providers};
use kobbler_metadata::video_metadata::tmdb::DiscoverQuery;

/// How long discover lists stay valid in the cache (6 hours).
const CACHE_TTL_SECS: i64 = 6 * 3600;

/// Handler for periodic discover content sync.
pub struct DiscoverSyncHandler {
    pool: PgPool,
    config: RuntimeConfigManager,
    storage_root: String,
}

impl DiscoverSyncHandler {
    pub fn new(pool: PgPool, config: RuntimeConfigManager, storage_root: String) -> Self {
        Self {
            pool,
            config,
            storage_root,
        }
    }

    /// Every shelf picture onto disk before the first viewer asks for it.
    async fn warm_art(&self) {
        let sections = match metadata_cache::list_by_provider(&self.pool, DISCOVER_PROVIDER).await {
            Ok(sections) => sections,
            Err(e) => {
                warn!("Failed to read discover shelves to warm their art: {e}");
                return;
            }
        };
        let sections: Vec<DiscoverSection> = sections
            .into_iter()
            .filter_map(|(_, value)| serde_json::from_value(value).ok())
            .collect();
        let mut srcs: Vec<String> = sections
            .into_iter()
            .flat_map(|s| s.items)
            .flat_map(|item| [item.backdrop_url, item.poster_url])
            .flatten()
            .collect();
        srcs.extend(kobbler_search::for_you::art_sources(&self.pool).await);
        kobbler_metadata::discover_art::warm_and_prune(
            &self.storage_root,
            srcs.iter().map(String::as_str),
        )
        .await;
    }

    async fn cache_section(
        &self,
        section: &DiscoverSection,
        expires: OffsetDateTime,
    ) -> Result<(), String> {
        metadata_cache::set(
            &self.pool,
            DISCOVER_PROVIDER,
            &section.section_key,
            &json!(section),
            expires,
        )
        .await
        .map_err(|e| format!("Failed to cache section '{}': {e}", section.section_key))
    }

    async fn sync_tmdb(&self) -> (usize, Vec<String>) {
        let mut total = 0;
        let mut errors = Vec::new();

        // Get TMDB config from DB
        let tmdb_config = match video_metadata_providers::list_enabled(&self.pool).await {
            Ok(providers) => providers
                .into_iter()
                .find(|p| p.provider_type == "tmdb")
                .map(|p| p.config),
            Err(e) => {
                errors.push(format!("Failed to query video providers: {e}"));
                return (0, errors);
            }
        };

        let config = match tmdb_config {
            Some(c) => c,
            None => {
                info!("TMDB not enabled, skipping discover sync");
                return (0, errors);
            }
        };

        let has_key = config
            .get("api_key")
            .and_then(|v| v.as_str())
            .is_some_and(|s| !s.is_empty());
        if !has_key {
            // Seeded `enabled = true` by migration 0049 with an empty config —
            // every fresh install starts here. Not configured yet is not an
            // error four times over.
            info!("TMDB enabled but no API key set, skipping discover sync");
            return (0, errors);
        }

        let client = kobbler_core::http::new_client();
        let tmdb =
            kobbler_metadata::video_metadata::tmdb::TmdbProvider::from_config(client, &config);
        let expires = OffsetDateTime::now_utc() + time::Duration::seconds(CACHE_TTL_SECS);

        let region = self.config.discover_region().await;
        match new_releases::row(&self.pool, &tmdb, &region).await {
            Ok(items) => {
                total += items.len();
                let section = DiscoverSection {
                    title: "New Releases".to_string(),
                    section_key: new_releases::SECTION_KEY.to_string(),
                    sort_order: 0,
                    kids: false,
                    items,
                };
                if let Err(e) = self.cache_section(&section, expires).await {
                    errors.push(e);
                }
            }
            Err(e) => errors.push(format!("TMDB new releases: {e}")),
        }

        // Standard rows — TV first
        let standard_sections: Vec<(&str, &str, i32)> = vec![
            ("trending_tv", "Trending TV Shows", 1),
            ("popular_tv", "Popular TV Shows", 2),
            ("trending_movies", "Trending Movies", 3),
            ("popular_movies", "Popular Movies", 4),
        ];

        for (key, title, order) in &standard_sections {
            let items: Vec<DiscoverItem> = match *key {
                "trending_tv" => match tmdb.trending_tv().await {
                    Ok(shows) => shows.into_iter().map(tv_to_discover_item).collect(),
                    Err(e) => {
                        errors.push(format!("TMDB {key}: {e}"));
                        continue;
                    }
                },
                "popular_tv" => match tmdb.popular_tv().await {
                    Ok(shows) => shows.into_iter().map(tv_to_discover_item).collect(),
                    Err(e) => {
                        errors.push(format!("TMDB {key}: {e}"));
                        continue;
                    }
                },
                "trending_movies" => match tmdb.trending_movies().await {
                    Ok(movies) => movies.into_iter().map(movie_to_discover_item).collect(),
                    Err(e) => {
                        errors.push(format!("TMDB {key}: {e}"));
                        continue;
                    }
                },
                "popular_movies" => match tmdb.popular_movies().await {
                    Ok(movies) => movies.into_iter().map(movie_to_discover_item).collect(),
                    Err(e) => {
                        errors.push(format!("TMDB {key}: {e}"));
                        continue;
                    }
                },
                _ => continue,
            };

            total += items.len();
            let section = DiscoverSection {
                title: title.to_string(),
                section_key: key.to_string(),
                sort_order: *order,
                kids: false,
                items,
            };
            if let Err(e) = self.cache_section(&section, expires).await {
                errors.push(e);
            }
        }

        // Streaming service rows from config
        let rt_config = self.config.get().await;
        let region = &rt_config.discover_region;
        let services = &rt_config.discover_streaming_services;

        // Clean up old service rows before writing new ones
        for prefix in ["service_", "kids_service_"] {
            if let Err(e) =
                metadata_cache::delete_by_prefix(&self.pool, DISCOVER_PROVIDER, prefix).await
            {
                errors.push(format!("Failed to clean old {prefix} rows: {e}"));
            }
        }

        let mut shelves: Vec<(String, String, i32, DiscoverQuery<'_>)> = vec![
            (
                "kids_movies".into(),
                "Family Movies".into(),
                0,
                DiscoverQuery {
                    provider_id: None,
                    region,
                    kids: true,
                },
            ),
            (
                "kids_tv".into(),
                "Kids TV".into(),
                1,
                DiscoverQuery {
                    provider_id: None,
                    region,
                    kids: true,
                },
            ),
        ];
        for (i, service) in services.iter().enumerate() {
            let sort_order = 10 + i as i32;
            for kids in [false, true] {
                let (key, title) = if kids {
                    (
                        format!("kids_service_{}", service.id),
                        format!("Kids on {}", service.name),
                    )
                } else {
                    (
                        format!("service_{}", service.id),
                        format!("Popular on {}", service.name),
                    )
                };
                shelves.push((
                    key,
                    title,
                    sort_order,
                    DiscoverQuery {
                        provider_id: Some(service.id),
                        region,
                        kids,
                    },
                ));
            }
        }

        for (section_key, title, sort_order, query) in shelves {
            // A kids-wide shelf is one medium each; a service shelf mixes both, as the
            // service's own home screen does.
            let (want_tv, want_movies) = match section_key.as_str() {
                "kids_movies" => (false, true),
                "kids_tv" => (true, false),
                _ => (true, true),
            };
            let mut items = Vec::new();
            if want_tv {
                match tmdb.discover_tv(&query).await {
                    Ok(shows) => items.extend(shows.into_iter().map(tv_to_discover_item)),
                    Err(e) => errors.push(format!("TMDB discover TV for {title}: {e}")),
                }
            }
            if want_movies {
                match tmdb.discover_movies(&query).await {
                    Ok(movies) => items.extend(movies.into_iter().map(movie_to_discover_item)),
                    Err(e) => errors.push(format!("TMDB discover movies for {title}: {e}")),
                }
            }

            if items.is_empty() {
                continue;
            }

            total += items.len();
            let section = DiscoverSection {
                title,
                section_key,
                sort_order,
                kids: query.kids,
                items,
            };
            if let Err(e) = self.cache_section(&section, expires).await {
                errors.push(e);
            }
        }

        let (related, related_errors) =
            kobbler_search::for_you::refresh_related(&self.pool, &tmdb).await;
        total += related;
        errors.extend(related_errors);

        (total, errors)
    }
}

#[async_trait]
impl JobHandler for DiscoverSyncHandler {
    fn job_type(&self) -> &'static str {
        "discover_sync"
    }

    fn max_concurrent(&self) -> usize {
        1
    }

    async fn execute(
        &self,
        job_id: Uuid,
        _payload: Value,
        cancel: CancellationToken,
    ) -> JobResult<Value> {
        nats_jobs::check_cancelled(&cancel)?;
        info!(job_id = %job_id, "Running discover content sync");

        let (item_count, sync_errors) = self.sync_tmdb().await;
        self.warm_art().await;

        if !sync_errors.is_empty() {
            for err in &sync_errors {
                warn!("Discover sync error: {err}");
            }
        }

        info!(
            items = item_count,
            errors = sync_errors.len(),
            "Discover sync complete"
        );

        Ok(json!({
            "items": item_count,
            "errors": sync_errors,
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use kobbler_metadata::video_metadata::types::{MovieResult, TvShowResult};

    #[test]
    fn discover_items_keep_the_backdrop() {
        let movie: MovieResult = serde_json::from_value(json!({
            "provider": "tmdb", "provider_id": "1", "title": "M",
            "backdrop_url": "https://image.tmdb.org/t/p/w1280/m.jpg"
        }))
        .unwrap();
        let show: TvShowResult = serde_json::from_value(json!({
            "provider": "tmdb", "provider_id": "2", "title": "S",
            "backdrop_url": "https://image.tmdb.org/t/p/w1280/s.jpg"
        }))
        .unwrap();

        assert_eq!(
            movie_to_discover_item(movie).backdrop_url.as_deref(),
            Some("https://image.tmdb.org/t/p/w1280/m.jpg")
        );
        assert_eq!(
            tv_to_discover_item(show).backdrop_url.as_deref(),
            Some("https://image.tmdb.org/t/p/w1280/s.jpg")
        );
    }
}
