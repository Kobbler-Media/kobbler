//! Every endpoint this crate serves. Registering them here compiles their handlers here too,
//! rather than all in `api`.

use crate::state::AppState;
use crate::{ingest, playback, speech};
use axum::Router;
use axum::routing::{delete, get, post, put};

pub fn router() -> Router<AppState> {
    Router::new()
        // TTS (text-to-speech)
        .route("/api/v1/admin/tts/status", get(speech::get_tts_status))
        .route("/api/v1/admin/tts/synthesize", post(speech::synthesize))
        .route(
            "/api/v1/admin/tts/presets",
            get(speech::list_presets).post(speech::create_preset),
        )
        .route(
            "/api/v1/admin/tts/presets/active",
            get(speech::get_active_preset).put(speech::set_active_preset),
        )
        .route(
            "/api/v1/admin/tts/presets/{preset_id}",
            put(speech::update_preset).delete(speech::delete_preset),
        )
        .route(
            "/api/v1/admin/tts/presets/{preset_id}/clip",
            get(speech::get_preset_clip)
                .post(speech::upload_preset_clip)
                .delete(speech::delete_preset_clip),
        )
        .route(
            "/api/v1/admin/tts/presets/{preset_id}/clip-from-audiobook",
            post(speech::create_preset_clip_from_audiobook),
        )
        .route(
            "/api/v1/admin/tts/presets/{preset_id}/transcribe-clip",
            post(speech::transcribe_preset_clip),
        )
        .route(
            "/api/v1/admin/tts/preview-sample",
            post(speech::preview_sample),
        )
        .route(
            "/api/v1/admin/tts/audiobook-clip",
            get(speech::get_audiobook_clip),
        )
        .route(
            "/api/v1/admin/tts/audiobook-clip/suggest",
            get(speech::suggest_audiobook_clip),
        )
        // Ingest queue
        .route(
            "/api/v1/ingest/{token}",
            post(ingest::kobload::kobload_ingest),
        )
        // Playback / Streaming
        .route(
            "/api/v1/admin/playback/sessions",
            post(playback::streaming::create_session),
        )
        .route(
            "/api/v1/admin/playback/handoff",
            get(playback::streaming::latest_handoff),
        )
        .route(
            "/api/v1/admin/playback/sessions/{id}",
            delete(playback::streaming::destroy_session),
        )
        .route(
            "/api/v1/admin/playback/enrich-backfill",
            post(playback::streaming::trigger_enrichment_backfill),
        )
        .route(
            "/api/v1/admin/playback/skip-detect-rerun",
            post(playback::streaming::rerun_skip_detect),
        )
        .route(
            "/api/v1/admin/playback/integrity-check",
            post(playback::streaming::run_integrity_check),
        )
        // Debrid streaming
        .route(
            "/api/v1/admin/stream/search",
            post(playback::debrid_stream::stream_search),
        )
        .route(
            "/api/v1/admin/stream/resolve",
            post(playback::debrid_stream::stream_resolve),
        )
        .route(
            "/api/v1/admin/stream/resolve/status",
            get(playback::debrid_stream::stream_resolve_status),
        )
        .route(
            "/api/v1/admin/stream/pause",
            get(playback::debrid_stream::stream_pause),
        )
        .route(
            "/api/v1/admin/stream/prewarm",
            post(playback::stream_prewarm::prewarm),
        )
        .route(
            "/api/v1/admin/stream/prewarm/{id}",
            delete(playback::stream_prewarm::release),
        )
        .route(
            "/api/v1/admin/stream/prewarm/{id}/claim",
            post(playback::stream_prewarm::claim),
        )
        .route(
            "/api/v1/admin/stream/prewarm/{id}/touch",
            post(playback::stream_prewarm::touch),
        )
        .route(
            "/api/v1/admin/stream/local",
            get(playback::stream_local::local_release),
        )
        .route(
            "/api/v1/admin/stream/{id}/play",
            get(playback::debrid_play::stream_play),
        )
        .route(
            "/api/v1/admin/stream/{id}/status",
            get(playback::debrid_stream::stream_status),
        )
        .route(
            "/api/v1/admin/stream/{id}",
            delete(playback::debrid_stream::stream_delete),
        )
        .route(
            "/api/v1/admin/stream/{id}/pin",
            post(playback::debrid_stream::stream_pin).delete(playback::debrid_stream::stream_unpin),
        )
        .route(
            "/api/v1/admin/stream/recent",
            get(playback::debrid_stream::stream_recent),
        )
        // Stremio API key management
        .route(
            "/api/v1/admin/settings/stremio-keys",
            get(playback::debrid_stream::list_stremio_keys)
                .post(playback::debrid_stream::create_stremio_key),
        )
        .route(
            "/api/v1/admin/settings/stremio-keys/{key_id}",
            delete(playback::debrid_stream::delete_stremio_key),
        )
        // Bulk want operations for authors and series
        .route("/api/v1/books/{book_id}", put(ingest::basic::upsert_book))
        .route(
            "/api/v1/books/{book_id}/cover",
            put(ingest::basic::upload_cover),
        )
        .route(
            "/api/v1/books/{book_id}/files/{format}",
            put(ingest::basic::upload_file),
        )
        .route(
            "/api/v1/books/{book_id}/ingest",
            put(ingest::atomic::atomic_ingest),
        )
        .route(
            "/api/v1/entitlements",
            post(ingest::basic::create_entitlement),
        )
}
