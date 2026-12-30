//! Debrid cache cleanup handler.
//!
//! Runs on a schedule to:
//! 1. Delete expired cache files (unused for the TTL, not held or pinned)
//! 2. Evict LRU files if total cache exceeds size limit
//! 3. Forget evicted files on every session that pointed at them

use async_trait::async_trait;
use kobbler_app::playback::cache_files::evict;
use kobbler_db::queue::JobResult;
use kobbler_db::queue::worker::JobHandler;
use kobbler_db::repositories::debrid_cache_files as cache_files;
use serde_json::Value;
use sqlx::PgPool;
use tokio_util::sync::CancellationToken;
use tracing::info;
use uuid::Uuid;

pub struct DebridCacheCleanupHandler {
    pool: PgPool,
    runtime_config: std::sync::Arc<kobbler_core::runtime_config::RuntimeConfigManager>,
}

impl DebridCacheCleanupHandler {
    pub fn new(
        pool: PgPool,
        runtime_config: std::sync::Arc<kobbler_core::runtime_config::RuntimeConfigManager>,
    ) -> Self {
        Self {
            pool,
            runtime_config,
        }
    }
}

#[async_trait]
impl JobHandler for DebridCacheCleanupHandler {
    fn job_type(&self) -> &'static str {
        "debrid_cache_cleanup"
    }

    fn max_concurrent(&self) -> usize {
        1
    }

    async fn execute(
        &self,
        _job_id: Uuid,
        _payload: Value,
        cancel: CancellationToken,
    ) -> JobResult<Value> {
        let retryable = |e: kobbler_db::repositories::RepositoryError| {
            kobbler_db::queue::JobError::Retryable(e.to_string())
        };
        let runtime = self.runtime_config.get().await;
        let expired = cache_files::expired(&self.pool, runtime.debrid_cache_ttl_secs)
            .await
            .map_err(retryable)?;

        let mut cleaned_bytes: i64 = 0;
        let mut cleaned_count = 0;
        for file in &expired {
            if cancel.is_cancelled() {
                break;
            }
            if self.evict(file).await {
                cleaned_bytes += file.file_size;
                cleaned_count += 1;
            }
        }
        if cleaned_count > 0 {
            info!(
                count = cleaned_count,
                bytes = cleaned_bytes,
                "Cleaned expired debrid cache files"
            );
        }

        let max_cache_bytes = runtime.debrid_cache_max_bytes;
        let total_size = cache_files::unpinned_bytes(&self.pool)
            .await
            .map_err(retryable)?;
        if total_size > max_cache_bytes {
            let excess = total_size - max_cache_bytes;
            info!(
                total_mb = total_size / (1024 * 1024),
                limit_mb = max_cache_bytes / (1024 * 1024),
                excess_mb = excess / (1024 * 1024),
                "Cache over limit, evicting LRU files"
            );
            let lru_files = cache_files::least_recently_used(&self.pool)
                .await
                .map_err(retryable)?;
            let mut freed: i64 = 0;
            for file in lru_files {
                if cancel.is_cancelled() || freed >= excess {
                    break;
                }
                if self.evict(&file).await {
                    freed += file.file_size;
                }
            }
            info!(freed_mb = freed / (1024 * 1024), "LRU eviction complete");
        }

        Ok(serde_json::json!({
            "expired_cleaned": cleaned_count,
            "expired_bytes": cleaned_bytes,
        }))
    }
}

impl DebridCacheCleanupHandler {
    async fn evict(&self, file: &cache_files::CachedFile) -> bool {
        evict(&self.pool, file).await
    }
}
