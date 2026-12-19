use sqlx::PgPool;
use uuid::Uuid;

pub(super) type JobEvents = tokio::sync::broadcast::Sender<kobbler_db::queue::JobEvent>;

/// How far a job has got, for the jobs page and the page of the item it works on. A failed update only costs the bar a step.
pub(super) struct Progress<'a> {
    pub pool: &'a PgPool,
    pub events: &'a JobEvents,
    pub job_id: Uuid,
    pub job_type: &'static str,
}

impl Progress<'_> {
    pub async fn report(&self, done: usize, total: usize) {
        if total == 0 {
            return;
        }
        let percent = (done.min(total) * 100 / total) as i32;
        let _ = kobbler_db::queue::update_progress(
            self.pool,
            self.events,
            self.job_id,
            self.job_type,
            percent,
            None,
        )
        .await;
    }
}
