use std::sync::Arc;
use std::time::{Duration, Instant};

use dashmap::DashMap;
use serde_json::Value;
use uuid::Uuid;

use super::restore::Interrupted;
use crate::playback::debrid_open::{SessionRow, WarmGate};
use crate::playback::debrid_stream::StreamResolveBody;
use crate::playback::progressive::DownloadTarget;
use crate::playback::streaming::SessionResponse;

pub(crate) const UNTOUCHED_FOR: Duration = Duration::from_secs(5 * 60);
pub(crate) const SAME_PREWARM_FOR: Duration = Duration::from_secs(10 * 60);
/// How long an ended prewarm is remembered, so a late claim learns it expired (410)
/// instead of never having existed (404).
pub(crate) const REMEMBERED_FOR: Duration = Duration::from_secs(30 * 60);
/// How stale a touch in the database may be; far less than any prewarm goes untouched.
const SAVE_TOUCH_EVERY: Duration = Duration::from_secs(60);
pub(crate) const PER_USER: usize = 2;

#[derive(Clone)]
pub enum Phase {
    Warm,
    Claimed(Box<SessionResponse>),
    Expired,
    Released,
}

#[derive(Clone)]
pub struct Prewarm {
    pub id: Uuid,
    pub user_id: Uuid,
    pub title: String,
    pub session_id: Uuid,
    pub release_key: Option<String>,
    pub option: Value,
    pub body: StreamResolveBody,
    pub opened: SessionResponse,
    pub row: SessionRow,
    pub remainder: Option<DownloadTarget>,
    pub gate: WarmGate,
    pub created_at: Instant,
    pub touched_at: Instant,
    pub touch_saved_at: Instant,
    pub untouched_for: Duration,
    pub ended_at: Option<Instant>,
    pub phase: Phase,
}

impl Prewarm {
    pub fn is_warm(&self) -> bool {
        matches!(self.phase, Phase::Warm)
    }

    pub fn untouched_too_long(&self) -> bool {
        self.is_warm() && self.touched_at.elapsed() > self.untouched_for
    }
}

type TitleKey = (Uuid, String);

/// Prewarms by id, and the one live prewarm for each user's title.
#[derive(Default)]
pub struct PrewarmStore {
    pub entries: DashMap<Uuid, Prewarm>,
    pub titles: DashMap<TitleKey, Uuid>,
    /// Prewarms a restart interrupted, not yet opened again.
    pub(crate) interrupted: DashMap<Uuid, Interrupted>,
    locks: DashMap<TitleKey, Arc<tokio::sync::Mutex<()>>>,
}

impl PrewarmStore {
    pub(crate) fn title_lock(&self, user_id: Uuid, title: &str) -> Arc<tokio::sync::Mutex<()>> {
        self.locks
            .entry((user_id, title.to_string()))
            .or_default()
            .clone()
    }

    pub(crate) fn for_title(&self, user_id: Uuid, title: &str) -> Option<Prewarm> {
        let id = *self.titles.get(&(user_id, title.to_string()))?;
        self.entries.get(&id).map(|e| e.clone())
    }

    /// The search option a viewer's live prewarm of the title warmed.
    pub fn warm_option_id(&self, user_id: Uuid, title: &str) -> Option<String> {
        self.for_title(user_id, title)
            .filter(Prewarm::is_warm)
            .and_then(|p| p.option["id"].as_str().map(String::from))
    }

    pub fn get(&self, id: Uuid) -> Option<Prewarm> {
        self.entries.get(&id).map(|e| e.clone())
    }

    pub fn insert(&self, prewarm: Prewarm) {
        self.titles
            .insert((prewarm.user_id, prewarm.title.clone()), prewarm.id);
        self.entries.insert(prewarm.id, prewarm);
    }

    /// `true` when the touch is due to be saved.
    pub(crate) fn touch(&self, id: Uuid) -> bool {
        let Some(mut e) = self.entries.get_mut(&id) else {
            return false;
        };
        let now = Instant::now();
        e.touched_at = now;
        let due = now.duration_since(e.touch_saved_at) >= SAVE_TOUCH_EVERY;
        if due {
            e.touch_saved_at = now;
        }
        due
    }

    /// Move a warm prewarm on; `false` when it had already left `Warm`.
    pub fn finish(&self, id: Uuid, phase: Phase) -> bool {
        let Some(mut e) = self.entries.get_mut(&id) else {
            return false;
        };
        if !e.is_warm() {
            return false;
        }
        e.phase = phase;
        e.ended_at = Some(Instant::now());
        let key = (e.user_id, e.title.clone());
        drop(e);
        self.titles.remove_if(&key, |_, v| *v == id);
        true
    }

    pub(crate) fn warm_for_user(&self, user_id: Uuid) -> Vec<Prewarm> {
        let mut warm: Vec<Prewarm> = self
            .entries
            .iter()
            .filter(|e| e.user_id == user_id && e.is_warm())
            .map(|e| e.clone())
            .collect();
        warm.sort_by_key(|p| p.created_at);
        warm
    }

    pub(crate) fn warm_for_release(&self, release_key: &str) -> Option<Prewarm> {
        self.entries
            .iter()
            .find(|e| e.is_warm() && e.release_key.as_deref() == Some(release_key))
            .map(|e| e.clone())
    }

    /// The file a warm prewarm of this release picked for the episode.
    pub(crate) fn warm_file(
        &self,
        release_key: &str,
        episode: Option<nats_jobs::StreamEpisode>,
    ) -> Option<i32> {
        self.entries
            .iter()
            .find(|e| {
                e.is_warm()
                    && e.row.release_key.as_deref() == Some(release_key)
                    && e.body.episode == episode
            })
            .and_then(|e| e.row.file_id)
    }

    /// The key kobload gave an NZB when a prewarm of it resolved.
    pub(crate) fn key_of_nzb(&self, nzb: &nats_jobs::NzbRef) -> Option<String> {
        self.entries
            .iter()
            .find(|e| e.row.nzb_ref.as_ref() == Some(nzb) && e.row.release_key.is_some())
            .and_then(|e| e.row.release_key.clone())
    }

    pub fn untouched(&self) -> Vec<Uuid> {
        self.entries
            .iter()
            .filter(|e| e.untouched_too_long())
            .map(|e| e.id)
            .collect()
    }

    pub(crate) fn forget_old(&self) {
        self.entries
            .retain(|_, e| e.ended_at.is_none_or(|at| at.elapsed() < REMEMBERED_FOR));
        self.locks
            .retain(|key, lock| self.titles.contains_key(key) || Arc::strong_count(lock) > 1);
    }

    /// Every prewarm's id with its session's id.
    #[doc(hidden)]
    pub fn entries_snapshot(&self) -> Vec<(Uuid, Uuid)> {
        self.entries.iter().map(|e| (e.id, e.session_id)).collect()
    }

    /// Age a prewarm as if `by` had passed since it was created and last touched.
    #[doc(hidden)]
    pub fn backdate(&self, id: Uuid, by: Duration) {
        if let Some(mut e) = self.entries.get_mut(&id) {
            e.created_at -= by;
            e.touched_at -= by;
            e.touch_saved_at -= by;
        }
    }
}
