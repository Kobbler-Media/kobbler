use async_trait::async_trait;
use nats_jobs::Publisher;
use serde_json::{Value, json};
use sqlx::PgPool;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use kobbler_acquire::plex_sync::sync::{Scope, sync};
use kobbler_db::queue::JobResult;
use kobbler_db::queue::worker::JobHandler;

/// Payload `{"plex_account_id": n}` syncs that Plex account, `{"everyone": true}` everyone, and
/// an empty one only the people who are due.
pub struct PlexSyncHandler {
    pool: PgPool,
    publisher: Publisher,
}

impl PlexSyncHandler {
    pub fn new(pool: PgPool, publisher: Publisher) -> Self {
        Self { pool, publisher }
    }
}

#[async_trait]
impl JobHandler for PlexSyncHandler {
    fn job_type(&self) -> &'static str {
        "plex_sync"
    }

    fn max_concurrent(&self) -> usize {
        1
    }

    async fn execute(
        &self,
        _job_id: Uuid,
        payload: Value,
        cancel: CancellationToken,
    ) -> JobResult<Value> {
        nats_jobs::check_cancelled(&cancel)?;
        let scope = match payload.get("plex_account_id").and_then(Value::as_i64) {
            Some(id) => Scope::Account(id),
            None if payload.get("everyone").and_then(Value::as_bool) == Some(true) => {
                Scope::Everyone
            }
            None => Scope::Due,
        };
        let summary = sync(&self.pool, &self.publisher, scope).await;
        Ok(json!(summary))
    }
}
