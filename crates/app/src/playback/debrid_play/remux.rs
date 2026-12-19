use axum::body::Body;
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};
use futures::StreamExt;
use kob_ffmpeg::format::input::InputContext;
use tracing::{debug, error};

/// Chunks of muxed output (up to 32 KiB each) held for a client that reads slower than the
/// remux runs. When they are full the remux waits.
const CHUNKS_IN_FLIGHT: usize = 32;
/// How long a read from the debrid host may stall before the remux gives up on it.
const UPSTREAM_READ_TIMEOUT_US: &str = "30000000";

/// Remux a debrid stream to fragmented MP4 as it downloads.
///
/// Video is copied as-is (zero CPU), audio is transcoded to AAC for browser
/// compatibility. Output is fragmented MP4 with `frag_keyframe+empty_moov`
/// so it's streamable without needing the moov atom at the end.
pub(super) async fn remux_proxy_stream(url: &str, audio_stream: Option<i32>) -> Response {
    let url = url.to_string();
    stream_fmp4(
        move || InputContext::open_with_options(&url, &[("rw_timeout", UPSTREAM_READ_TIMEOUT_US)]),
        audio_stream,
        StatusCode::BAD_GATEWAY,
    )
    .await
}

/// Remux a local file to fragmented MP4.
pub(super) async fn remux_local_file(
    path: &std::path::Path,
    audio_stream: Option<i32>,
) -> Response {
    let path = path.to_path_buf();
    stream_fmp4(
        move || InputContext::open_path(&path),
        audio_stream,
        StatusCode::INTERNAL_SERVER_ERROR,
    )
    .await
}

/// Opens the source, then remuxes it on the blocking pool while the response streams what
/// it muxes. The channel paces the remux to the client; when the client goes, the next
/// send fails and the remux stops. `open_failed` is the status for a source that will not
/// open, which is decided before any of the response is sent.
async fn stream_fmp4(
    open: impl FnOnce() -> kob_ffmpeg::Result<InputContext> + Send + 'static,
    audio_stream: Option<i32>,
    open_failed: StatusCode,
) -> Response {
    let input = match tokio::task::spawn_blocking(open).await {
        Ok(Ok(input)) => input,
        Ok(Err(e)) => {
            error!(error = %e, "remux source would not open");
            return (open_failed, "remux source unavailable").into_response();
        }
        Err(e) => {
            error!(error = %e, "remux open task failed");
            return (StatusCode::INTERNAL_SERVER_ERROR, "remux unavailable").into_response();
        }
    };

    // Without an explicit track the remux keeps whichever audio it rates best, not the one
    // the viewer's language preference picked.
    let audio = audio_stream.and_then(|i| u32::try_from(i).ok());
    let (tx, rx) = tokio::sync::mpsc::channel::<Vec<u8>>(CHUNKS_IN_FLIGHT);
    tokio::task::spawn_blocking(move || {
        let sink = Box::new(move |chunk: &[u8]| tx.blocking_send(chunk.to_vec()).is_ok());
        let encoder = kobbler_media::streaming::decision::aac_encoder();
        if let Err(e) = kob_ffmpeg::remux::remux_to_fmp4_stream(input, audio, encoder, sink, None) {
            // Also how a client that stopped reading ends it.
            debug!(error = %e, "fMP4 remux ended early");
        }
    });

    let body = tokio_stream::wrappers::ReceiverStream::new(rx).map(Ok::<_, std::io::Error>);
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "video/mp4")
        // No Content-Length — chunked transfer since we don't know remuxed size
        .body(Body::from_stream(body))
        .unwrap()
        .into_response()
}
