//! Everything a request or job handler can reach.

use kobbler_core::config::Config;
use kobbler_core::events::IngestQueueEvent;
use kobbler_core::runtime_config::RuntimeConfigManager;
use kobbler_db::db::DbPool;
use std::sync::Arc;
use std::sync::atomic::AtomicBool;
use tokio::sync::broadcast;

#[derive(Clone)]
pub struct AppState {
    pub pool: DbPool,
    pub config: Arc<Config>,
    pub runtime_config: RuntimeConfigManager,
    pub library_events: broadcast::Sender<kobbler_core::events::LibraryEvent>,
    pub job_events: broadcast::Sender<kobbler_db::queue::JobEvent>,
    pub ingest_queue_events: broadcast::Sender<IngestQueueEvent>,
    pub nats: kobbler_db::queue::connection::NatsState,
    pub search: Arc<dyn kobbler_search::search::SearchBackend>,
    pub playback_sessions:
        Arc<dashmap::DashMap<uuid::Uuid, kobbler_media::streaming::session::PlaybackSession>>,
    pub cue_trim_cache: Arc<kobbler_media::ffmpeg::mkv_cue_cache::CueTrimCache>,
    pub hw_accel: Arc<kobbler_media::ffmpeg::detect::HwAccel>,
    pub encoder_caps: Arc<kobbler_media::ffmpeg::detect::EncoderCaps>,
    pub decoder_caps: kobbler_media::ffmpeg::detect::DecoderCaps,
    /// Lazily-created GPU device context for hardware-accelerated decoding
    /// (NVDEC/VAAPI). The underlying context (~100MB VRAM for CUDA) is only built
    /// on first transcode and released after an idle grace period.
    pub hw_device: Arc<kob_ffmpeg::hw::device::LazyHwDevice>,
    /// VAAPI device for encoder fallback when primary accel is NVENC.
    /// Created once at startup to avoid concurrent `cuCtxCreate` races.
    pub vaapi_fallback_device: Option<kob_ffmpeg::hw::device::SharedHwDevice>,
    pub session_gates: kobbler_media::streaming::session_gate::SessionGates,
    /// Last position each user's devices saved, per show/movie. See `watch_handoff`.
    pub watch_handoffs: Arc<crate::watch_handoff::HandoffStore>,
    pub gpu_lock: kobbler_core::gpu::GpuLock,
    pub login_limiter: Arc<kobbler_core::rate_limit::RateLimiter>,
    pub cancel_registry: nats_jobs::CancelRegistry,
    /// Streams opened to probe them, by session, until its player first connects.
    pub live_streams: Arc<dashmap::DashMap<uuid::Uuid, crate::live_sessions::iptv::LiveStream>>,
    /// Live TV tuner leases, tunes and viewing sessions. Separate from the IPTV
    /// maps because the tuner is a LAN device with a hard 4-slot cap, not a pool
    /// of interchangeable remote sources.
    pub livetv: Arc<crate::live_sessions::livetv::LivetvState>,
    pub stremio_play_cache: Arc<
        dashmap::DashMap<
            crate::stremio_sessions::PlayKey,
            crate::stremio_sessions::CachedStremioRedirect,
        >,
    >,
    pub stremio_resolve_locks: Arc<
        dashmap::DashMap<crate::stremio_sessions::PlayKey, std::sync::Arc<tokio::sync::Mutex<()>>>,
    >,
    /// Series episodes Stremio plays, by session, for warming the next one.
    pub stremio_watches: Arc<dashmap::DashMap<uuid::Uuid, crate::stremio_sessions::Watch>>,
    pub stremio_leads: Arc<dashmap::DashMap<(uuid::Uuid, String), crate::stremio_sessions::Lead>>,
    pub debrid_session_index: Arc<kobbler_media::streaming::release_sessions::ReleaseSessions>,
    /// Per-key locks for serializing debrid session creation.
    pub debrid_resolve_locks: Arc<dashmap::DashMap<String, std::sync::Arc<tokio::sync::Mutex<()>>>>,
    /// Instant Stream: debrid sessions warmed ahead of a Play press, until claimed.
    pub stream_prewarms: Arc<crate::playback::stream_prewarm::PrewarmStore>,
    pub downloads_ahead: Arc<crate::download_ahead::DownloadsAhead>,
    pub tts_casts: Arc<kobbler_media::tts::cast::CastRenders>,
    /// Set to true after the first media_root_scan completes a full scan.
    /// Backfill handlers skip their work until this is set, preventing them
    /// from queuing jobs for files that haven't been checked for deletion yet.
    pub initial_scan_complete: Arc<AtomicBool>,
    /// Per-media-root concurrency gate for heavy NAS IO (thumbnails, skip detect,
    /// extract). Configured via `media_roots.max_concurrent_io`.
    pub media_root_io_gate: kobbler_db::queue::MediaRootIoGate,
    /// Optional CIFS contention monitor. Always-on struct, but only polls when
    /// `config.nas_health_monitoring` is true.
    pub nas_health: kobbler_core::nas_health::NasHealthMonitor,
}
