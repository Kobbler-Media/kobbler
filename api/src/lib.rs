#![recursion_limit = "512"]

//! Kobbler API library - exposes modules for integration testing.

pub mod admin_bootstrap;
pub mod nats;

use kobbler_app::state::AppState;
use kobbler_core::config::Config;
use kobbler_core::runtime_config::RuntimeConfigManager;
use kobbler_db::db::DbPool;

use axum::Router;
use axum::extract::DefaultBodyLimit;
use axum::http::header::{ACCEPT, AUTHORIZATION, CONTENT_TYPE};
use axum::http::{HeaderValue, Method};
use axum::routing::IntoMakeService;
use axum::serve::Serve;
use std::sync::Arc;
use std::sync::atomic::AtomicBool;
use tokio::net::TcpListener;
use tokio::sync::broadcast;
use tower_http::cors::{Any, CorsLayer};

/// Serves `app` on `listener`. Handed a bare `Router`, axum rebuilds every route for each
/// connection, which holds up the next one; `into_make_service` builds them once.
pub fn serve(
    listener: TcpListener,
    app: Router,
) -> Serve<TcpListener, IntoMakeService<Router>, Router> {
    axum::serve(listener, app.into_make_service())
}

/// Create the API router with the given state.
/// This is extracted so tests can create a router without running the full server.
pub fn create_router(state: AppState) -> Router {
    let cors = {
        let origins = state
            .config
            .web_origins
            .iter()
            .filter_map(|origin| HeaderValue::from_str(origin).ok())
            .collect::<Vec<_>>();

        let base_cors = CorsLayer::new()
            .allow_methods([
                Method::GET,
                Method::POST,
                Method::PUT,
                Method::DELETE,
                Method::OPTIONS,
            ])
            .allow_headers([CONTENT_TYPE, AUTHORIZATION, ACCEPT]);

        // Can't combine credentials with wildcard origin, so only enable credentials
        // when specific origins are configured
        if origins.is_empty() {
            base_cors.allow_origin(Any)
        } else {
            base_cors.allow_credentials(true).allow_origin(origins)
        }
    };

    Router::new()
        .merge(kobbler_app::router::router())
        .merge(kobbler_catalog::router::router())
        .merge(kobbler_chatbot::router::router())
        .merge(kobbler_routes::router::router(&state))
        .layer(axum::middleware::from_fn_with_state(
            state.clone(),
            kobbler_routes::kids_guard::deny_kids_surfaces,
        ))
        .layer(axum::middleware::from_fn_with_state(
            state.clone(),
            kobbler_app::library_edits::require_editor,
        ))
        .layer(axum::middleware::from_fn(
            kobbler_routes::image_cache::revalidate_images,
        ))
        .layer(DefaultBodyLimit::max(state.config.http_max_body_bytes))
        .layer(cors)
        .with_state(state)
}

/// Explicit override for the standalone GPU-scheduler fallback.
///
/// `KOBBLER_GPU_STANDALONE` forces the local gate's seed mode regardless of the
/// koblem-routing config:
/// - `1` / `true` / `yes` / `on`  → force STANDALONE (seed the static defaults).
/// - `0` / `false` / `no` / `off` → force DELEGATE (never seed; stay a no-op).
/// - unset / unrecognised         → auto (derive from `use_local_gpu_lock()`).
fn gpu_standalone_override() -> Option<bool> {
    let raw = std::env::var("KOBBLER_GPU_STANDALONE").ok()?;
    match raw.trim().to_ascii_lowercase().as_str() {
        "1" | "true" | "yes" | "on" => Some(true),
        "0" | "false" | "no" | "off" => Some(false),
        other => {
            tracing::warn!("KOBBLER_GPU_STANDALONE={other:?} not understood; using auto mode");
            None
        }
    }
}

/// Opt-in VRAM reservation for a co-located LLM server (`KOBBLER_GPU_RESERVE_LLM`).
///
/// kobbler never acquires `Llm` itself; the reservation only exists so a
/// long-lived LLM sharing the card is not admitted on top of. Off by default:
/// reserving a peak nothing holds would starve STT/TTS/vision on a single card.
fn gpu_reserve_llm() -> bool {
    std::env::var("KOBBLER_GPU_RESERVE_LLM").is_ok_and(|raw| {
        matches!(
            raw.trim().to_ascii_lowercase().as_str(),
            "1" | "true" | "yes" | "on"
        )
    })
}

/// Create an AppState with the given pool, config, and runtime config manager.
#[allow(clippy::too_many_arguments)]
pub fn create_app_state(
    pool: DbPool,
    config: Config,
    runtime_config: RuntimeConfigManager,
    nats_state: kobbler_db::queue::connection::NatsState,
    search_backend: Arc<dyn kobbler_search::search::SearchBackend>,
    hw_accel: kobbler_media::ffmpeg::detect::HwAccel,
    encoder_caps: kobbler_media::ffmpeg::detect::EncoderCaps,
    decoder_caps: kobbler_media::ffmpeg::detect::DecoderCaps,
    cancel_registry: nats_jobs::CancelRegistry,
) -> AppState {
    // Lazily-built GPU device context for hardware-accelerated decoding. The
    // context is created on first transcode and released when idle, so VRAM is
    // only held while transcoding is actually happening.
    let hw_device_spec = match &hw_accel {
        kobbler_media::ffmpeg::detect::HwAccel::Nvenc => {
            Some(kob_ffmpeg::hw::device::HwDeviceSpec::cuda())
        }
        kobbler_media::ffmpeg::detect::HwAccel::Vaapi { device } => Some(
            kob_ffmpeg::hw::device::HwDeviceSpec::vaapi(Some(device.clone())),
        ),
        kobbler_media::ffmpeg::detect::HwAccel::None => None,
    };
    let hw_device = Arc::new(kob_ffmpeg::hw::device::LazyHwDevice::new(hw_device_spec));

    // When primary accel is NVENC, pre-create a VAAPI fallback device for encoder
    // fallback chains. Creating VAAPI contexts per-request races with concurrent
    // CUDA operations and can segfault.
    let vaapi_fallback_device: Option<kob_ffmpeg::hw::device::SharedHwDevice> =
        if matches!(&hw_accel, kobbler_media::ffmpeg::detect::HwAccel::Nvenc) {
            match kob_ffmpeg::hw::device::HwDeviceContext::vaapi() {
                Ok(ctx) => {
                    tracing::info!("VAAPI fallback device created for NVENC encoder fallback");
                    Some(std::sync::Arc::new(ctx))
                }
                Err(e) => {
                    tracing::debug!("No VAAPI fallback available: {e}");
                    None
                }
            }
        } else {
            None
        };

    let (library_events, _) = broadcast::channel(config.library_events_buffer);
    let (job_events, _) = broadcast::channel(2048);
    let (ingest_queue_events, _) = broadcast::channel(64);
    let gpu_lock = {
        let lock = kobbler_core::gpu::GpuLock::new();
        if let Some(rt) = runtime_config.try_get() {
            // Local lock disables itself when koblem owns the authoritative
            // lock (avoids double-gating when routing via koblem). Still
            // respects gpu_preempt_tts as the master switch.
            let enabled = rt.gpu_preempt_tts && rt.use_local_gpu_lock();
            lock.set_enabled(enabled);
            lock.set_service_urls(
                rt.stt_service_url.clone(),
                rt.tts_service_url.clone(),
                rt.vision_service_url.clone(),
            );

            // Standalone: koblem is not the GPU authority, so kobbler talks to
            // the GPU services directly and there is nothing to delegate
            // coordination to. Seed the local gate from the detected cards so
            // kobbler's own GPU jobs go through VRAM-budget admission instead of
            // racing. When koblem IS the authority the gate seeds nothing and
            // stays a no-op: every acquire_for_* returns a no-op guard.
            //
            // `KOBBLER_GPU_STANDALONE` forces either mode.
            let standalone = match gpu_standalone_override() {
                Some(forced) => forced,
                None => rt.use_local_gpu_lock(),
            };
            if standalone {
                let cards = kobbler_core::gpu_defaults::detect_cards();
                let engines = kobbler_core::gpu_defaults::default_engines(&cards);
                let card_count = cards.len();
                lock.set_cards(cards);
                for (kind, eng) in engines {
                    lock.set_engine_config(kind, eng);
                }
                if gpu_reserve_llm() {
                    lock.seed_resident(kobbler_core::gpu::ServiceKind::Llm);
                }
                tracing::info!(
                    "GPU lock: STANDALONE mode — seeded local scheduler from {card_count} \
                     detected GPU card(s); gate enabled={enabled}"
                );
            } else {
                tracing::info!(
                    "GPU lock: DELEGATE mode — koblem owns the authoritative GPU \
                     scheduler; local gate seeds no cards (no-op)"
                );
            }
        }
        lock
    };
    let livetv_pool = pool.clone();
    let media_root_io_gate = kobbler_db::queue::MediaRootIoGate::new(pool.clone());
    let nas_health_monitor = kobbler_core::nas_health::NasHealthMonitor::new();
    nas_health_monitor.clone().spawn(
        config.nas_health_monitoring,
        config.nas_health_stats_path.clone(),
    );
    AppState {
        pool,
        config: Arc::new(config),
        runtime_config,
        library_events,
        job_events,
        ingest_queue_events,
        nats: nats_state,
        search: search_backend,
        playback_sessions: Arc::new(dashmap::DashMap::new()),
        cue_trim_cache: Arc::new(kobbler_media::ffmpeg::mkv_cue_cache::CueTrimCache::new()),
        session_gates: Default::default(),
        watch_handoffs: Arc::new(dashmap::DashMap::new()),
        hw_accel: Arc::new(hw_accel),
        encoder_caps: Arc::new(encoder_caps),
        decoder_caps,
        hw_device,
        vaapi_fallback_device,
        gpu_lock,
        login_limiter: Arc::new(kobbler_core::rate_limit::RateLimiter::new(
            10,
            std::time::Duration::from_secs(60),
        )),
        cancel_registry,
        live_streams: Arc::new(dashmap::DashMap::new()),
        livetv: kobbler_app::live_sessions::livetv::LivetvState::new(
            kobbler_livetv::livetv::tuner_lease::TunerLeases::new(livetv_pool),
        ),
        stremio_play_cache: Arc::new(dashmap::DashMap::new()),
        stremio_resolve_locks: Arc::new(dashmap::DashMap::new()),
        stremio_watches: Arc::default(),
        stremio_leads: Arc::default(),
        debrid_session_index: Arc::default(),
        debrid_resolve_locks: Arc::new(dashmap::DashMap::new()),
        stream_prewarms: Arc::default(),
        downloads_ahead: Arc::default(),
        tts_casts: Arc::default(),
        initial_scan_complete: Arc::new(AtomicBool::new(false)),
        media_root_io_gate,
        nas_health: nas_health_monitor,
    }
}
