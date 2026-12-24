//! Recording what a live tune is already buffering. While it runs the buffer is the
//! recording; when it ends the recording gets its own copy and the tune goes back to being
//! only a tune.

use std::path::PathBuf;

use time::OffsetDateTime;
use tracing::{info, warn};
use uuid::Uuid;

use super::livetv::{
    SessionError, discard_buffer, dispose, exhausted, session_failure, tune_for_session,
};
use crate::state::AppState;
use kobbler_core::events::LibraryEvent;
use kobbler_db::repositories::livetv_recordings::{self, RecordingRow};
use kobbler_db::repositories::{RepositoryError, livetv_channels, livetv_guide, livetv_sessions};
use kobbler_livetv::livetv::recorder;
use kobbler_livetv::livetv::tuner_source::TuneFailure;

pub struct TuneRecording {
    pub id: Uuid,
    /// The listed end plus its padding.
    pub ends_at: OffsetDateTime,
    /// The row is closed and its files are being cut from the buffer, which has to stay
    /// whole until that is done.
    ending: bool,
}

pub struct RecordRequest {
    pub session_id: String,
    pub guide_id: Option<Uuid>,
    /// To the end of the programme, rather than until stopped.
    pub programme: bool,
}

/// The recording this session's channel is getting: the one already running if there is
/// one, a scheduled one taken over, or a new one from the start of the buffer.
pub async fn record(state: &AppState, req: RecordRequest) -> Result<RecordingRow, SessionError> {
    // A client that hangs up must not leave a row marked recording with no tune behind it.
    let state = state.clone();
    tokio::spawn(async move { start(&state, req).await })
        .await
        .map_err(|e| SessionError::Other(e.into()))?
}

async fn start(state: &AppState, req: RecordRequest) -> Result<RecordingRow, SessionError> {
    let _gate = state.livetv.recording_gate.lock().await;
    let sid = req.session_id.as_str();
    if let Some(failure) = session_failure(state, sid) {
        return Err(SessionError::TuneFailed(failure));
    }
    let key = tune_for_session(state, sid).ok_or(SessionError::SessionNotFound)?;
    let (channel_id, tuned_at, buffer_dir, current, evicted) = {
        let tune = state
            .livetv
            .tunes
            .get(&key)
            .ok_or(SessionError::SessionNotFound)?;
        (
            tune.channel_id,
            tune.started_at,
            tune.buffer_dir.to_string_lossy().to_string(),
            tune.recording.as_ref().map(|r| r.id),
            tune.lease.is_evicted(),
        )
    };
    if let Some(id) = current
        && let Some(row) = livetv_recordings::get_by_id(&state.pool, id).await?
        && row.status == "recording"
    {
        return Ok(row);
    }

    let now = OffsetDateTime::now_utc();
    // A guide entry that has already finished is a stale reference, not a request. The
    // player reads the session's `now` once at tune-in and keeps sending it, so forty
    // minutes into a watch it names a programme that is over.
    let requested = match req.guide_id {
        Some(id) => livetv_guide::get_by_id(&state.pool, id).await?,
        None => None,
    };
    let guide = match requested {
        Some(g) if g.end_time > now => Some(g),
        _ => {
            livetv_guide::now_and_next(&state.pool, channel_id, now)
                .await?
                .0
        }
    };
    let booked = match &guide {
        Some(g) => livetv_recordings::get_by_guide_id(&state.pool, g.id).await?,
        None => None,
    };
    if let Some(row) = &booked
        && row.status == "recording"
    {
        return Ok(row.clone());
    }

    let channel = livetv_channels::get_by_id(&state.pool, channel_id)
        .await?
        .ok_or(SessionError::ChannelNotFound)?;
    if evicted {
        return Err(exhausted(&channel, "a recording took this tuner"));
    }

    let runtime = state.runtime_config.get().await;
    let cap = time::Duration::hours(runtime.livetv_buffer_cap_hours.clamp(1, 24));
    let scheduled_end = match &guide {
        Some(g) if req.programme => g.end_time,
        _ => now + cap,
    };
    let mut row = None;
    if let Some(booked) = booked.filter(|r| r.status == "scheduled") {
        row = livetv_recordings::take_over_scheduled(
            &state.pool,
            booked.id,
            &buffer_dir,
            tuned_at,
            scheduled_end,
        )
        .await?;
        if row.is_none()
            && let Some(theirs) = livetv_recordings::get_by_id(&state.pool, booked.id).await?
            && theirs.status == "recording"
        {
            return Ok(theirs);
        }
    }
    let row = match row {
        Some(row) => row,
        None => {
            let g = guide.as_ref();
            livetv_recordings::create(
                &state.pool,
                livetv_recordings::CreateRecording {
                    channel_id,
                    guide_id: g.map(|g| g.id),
                    series_rule_id: None,
                    title: g.map_or_else(|| "Live TV".to_string(), |g| g.title.clone()),
                    episode_number: g.and_then(|g| g.episode_number.clone()),
                    episode_title: g.and_then(|g| g.episode_title.clone()),
                    episode_key: g.and_then(|g| g.episode_key.clone()),
                    series_id: g.and_then(|g| g.series_id.clone()),
                    synopsis: g.and_then(|g| g.synopsis.clone()),
                    // Retroactive: the buffer already runs back to tune-in.
                    scheduled_start: tuned_at,
                    scheduled_end,
                    actual_start: Some(tuned_at),
                    status: "recording".to_string(),
                    output_dir: Some(buffer_dir),
                    container: Some("hls".to_string()),
                    video_codec: Some("h264".to_string()),
                    audio_codec: Some("aac".to_string()),
                    padding_before_secs: 0,
                    padding_after_secs: 0,
                    image_url: g.and_then(|g| g.image_url.clone().or_else(|| g.poster_url.clone())),
                },
            )
            .await?
        }
    };

    if !promote(state, &key, &row) {
        let lost = "the tuner was lost as the recording started";
        livetv_recordings::finish(&state.pool, row.id, "failed", Some(lost)).await?;
        return Err(exhausted(&channel, lost));
    }
    livetv_sessions::set_recording(&state.pool, sid, row.id).await?;
    announce(state, row.id, "recording");
    Ok(row)
}

fn promote(state: &AppState, key: &str, row: &RecordingRow) -> bool {
    let Some(mut tune) = state.livetv.tunes.get_mut(key) else {
        return false;
    };
    if !state.livetv.leases.promote(tune.lease.id(), row.id) {
        return false;
    }
    tune.recording = Some(TuneRecording {
        id: row.id,
        ends_at: row.scheduled_end + time::Duration::seconds(i64::from(row.padding_after_secs)),
        ending: false,
    });
    true
}

/// What the viewers of a channel see being recorded, whoever started it.
pub async fn running(
    state: &AppState,
    channel_id: Uuid,
) -> Result<Option<RecordingRow>, RepositoryError> {
    let of_tune = state
        .livetv
        .tunes
        .get(&format!("c:{channel_id}"))
        .and_then(|t| t.recording.as_ref().map(|r| r.id));
    livetv_recordings::running_on_channel(
        &state.pool,
        channel_id,
        of_tune,
        OffsetDateTime::now_utc(),
    )
    .await
}

/// Stops or cancels a recording, however it is being captured. False if it was neither
/// running nor scheduled.
pub async fn stop(state: &AppState, id: Uuid) -> Result<bool, RepositoryError> {
    let state = state.clone();
    let stopped = tokio::spawn(async move {
        let (changed, buffer) = {
            let _gate = state.livetv.recording_gate.lock().await;
            let changed = livetv_recordings::cancel(&state.pool, id).await?;
            (changed, begin_ending(&state, id))
        };
        if let Some(buffer) = buffer {
            end_on_tune(&state, id, buffer).await;
        }
        Ok(changed)
    });
    stopped
        .await
        .map_err(|e| RepositoryError::Database(sqlx::Error::Io(std::io::Error::other(e))))?
}

/// Removes a recording and its files, stopping it first.
pub async fn delete(
    state: &AppState,
    id: Uuid,
    output_dir: Option<&str>,
) -> Result<(), RepositoryError> {
    {
        let _gate = state.livetv.recording_gate.lock().await;
        livetv_recordings::cancel(&state.pool, id).await?;
        release(state, id, false);
    }
    // While it runs the files are the live buffer's, which goes when its viewers do.
    if let Some(dir) = output_dir.map(std::path::Path::new)
        && dir
            .file_name()
            .is_some_and(|n| n == id.to_string().as_str())
    {
        let _ = tokio::fs::remove_dir_all(dir).await;
    }
    livetv_recordings::delete(&state.pool, id).await?;
    Ok(())
}

/// Finishes recordings that have reached their end, and keeps the claim on the rest: a
/// scheduler job still queued for a recording takes it once its heartbeat goes stale.
pub async fn sweep(state: &AppState) {
    let now = OffsetDateTime::now_utc();
    let recordings: Vec<(Uuid, bool)> = state
        .livetv
        .tunes
        .iter()
        .filter_map(|t| t.recording.as_ref().map(|r| (r.id, r.ends_at <= now)))
        .collect();
    for (id, due) in recordings {
        if !due {
            if let Err(e) = livetv_recordings::heartbeat(&state.pool, id).await {
                warn!(recording_id = %id, error = %e, "live TV recording heartbeat failed");
            }
            continue;
        }
        let buffer = {
            let _gate = state.livetv.recording_gate.lock().await;
            if let Err(e) = livetv_recordings::finish(&state.pool, id, "completed", None).await {
                warn!(recording_id = %id, error = %e, "closing a live TV recording failed");
                continue;
            }
            begin_ending(state, id)
        };
        if let Some(buffer) = buffer {
            let captured = end_on_tune(state, id, buffer).await;
            close(state, id, captured, "nothing was captured").await;
        }
    }
}

/// The tune is already out of the map and its buffer kept, so only the recording is left.
pub(super) fn tune_died(
    state: &AppState,
    recording: TuneRecording,
    buffer: PathBuf,
    reason: TuneFailure,
) {
    if recording.ending {
        return;
    }
    let state = state.clone();
    tokio::spawn(async move {
        let id = recording.id;
        if let Err(e) = livetv_recordings::finish(&state.pool, id, "completed", None).await {
            warn!(recording_id = %id, error = %e, "closing a live TV recording failed");
            return;
        }
        let captured = cut(&state, id, &buffer).await;
        if captured.is_some() {
            discard_buffer(buffer, id.to_string()).await;
        }
        close(&state, id, captured, &reason.message).await;
    });
}

/// Claims the end of a recording a tune is making. `None` if no tune is, or if something
/// else is ending it already.
fn begin_ending(state: &AppState, id: Uuid) -> Option<PathBuf> {
    state.livetv.tunes.iter_mut().find_map(|mut tune| {
        let recording = tune
            .recording
            .as_mut()
            .filter(|r| r.id == id && !r.ending)?;
        recording.ending = true;
        Some(tune.buffer_dir.clone())
    })
}

async fn end_on_tune(state: &AppState, id: Uuid, buffer: PathBuf) -> Option<f64> {
    let captured = cut(state, id, &buffer).await;
    release(state, id, captured.is_none());
    captured
}

/// Gives the recording its own files, beside the buffer so they can be links. `None` if
/// that failed and the buffer's are still the only ones.
async fn cut(state: &AppState, id: Uuid, buffer: &std::path::Path) -> Option<f64> {
    let own = buffer.with_file_name(id.to_string());
    let done = async {
        let cut = recorder::cut_from_buffer(buffer, &own).await?;
        let known = livetv_recordings::set_files(
            &state.pool,
            id,
            &own.to_string_lossy(),
            cut.duration_seconds,
            cut.size_bytes as i64,
        )
        .await?;
        Ok::<_, anyhow::Error>((cut.duration_seconds, known))
    }
    .await;
    match done {
        Ok((seconds, known)) => {
            // Deleted while it was being cut.
            if !known {
                let _ = tokio::fs::remove_dir_all(&own).await;
            }
            info!(recording_id = %id, seconds, "live TV recording cut from its buffer");
            Some(seconds)
        }
        Err(e) => {
            warn!(recording_id = %id, error = %e, "cutting a recording from its buffer failed, keeping the buffer");
            let _ = tokio::fs::remove_dir_all(&own).await;
            None
        }
    }
}

/// The tune is only its viewers' again, or over if it has none.
fn release(state: &AppState, id: Uuid, keep_buffer: bool) {
    let key = state
        .livetv
        .tunes
        .iter()
        .find(|t| t.recording.as_ref().is_some_and(|r| r.id == id))
        .map(|t| t.key.clone());
    let Some(key) = key else { return };
    let lease = {
        let Some(mut tune) = state.livetv.tunes.get_mut(&key) else {
            return;
        };
        if tune.recording.as_ref().is_none_or(|r| r.id != id) {
            return;
        }
        tune.recording = None;
        tune.keep_buffer |= keep_buffer;
        tune.lease.id()
    };
    let unwatched = state.livetv.tunes.remove_if(&key, |_, t| {
        t.lease.id() == lease && t.recording.is_none() && t.attached.is_empty()
    });
    match unwatched {
        // Still a recording's lease, which frees its tuner at once rather than lingering.
        Some((_, tune)) => dispose(tune),
        None => state.livetv.leases.hand_to_viewers(lease),
    }
}

/// For an ending nobody asked for, where having captured nothing is a failure.
async fn close(state: &AppState, id: Uuid, captured: Option<f64>, why_nothing: &str) {
    let status = if captured == Some(0.0) {
        if let Err(e) =
            livetv_recordings::set_status(&state.pool, id, "failed", Some(why_nothing)).await
        {
            warn!(recording_id = %id, error = %e, "closing a live TV recording failed");
        }
        "failed"
    } else {
        "completed"
    };
    announce(state, id, status);
}

fn announce(state: &AppState, id: Uuid, status: &str) {
    let _ = state
        .library_events
        .send(LibraryEvent::LivetvRecordingUpdated {
            recording_id: id,
            status: status.to_string(),
        });
}
