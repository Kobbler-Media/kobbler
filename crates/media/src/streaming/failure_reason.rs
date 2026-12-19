//! The sentence a viewer sees when a playlist or segment request fails.
//!
//! hls.js hands the player the failed request but never its body, so the reason
//! travels in a header. Every value is a fixed sentence: the session's own error
//! text carries segment numbers, paths and ffmpeg output, none of which belongs
//! on a viewer's screen.

use axum::body::Body;
use axum::http::{Response, StatusCode, header};
use axum::response::IntoResponse;

pub const HEADER: &str = "X-Kobbler-Error";

pub const PENDING: &str = "The stream is still getting ready.";
pub const RESTARTING: &str = "The stream is restarting.";
pub const ENDED: &str = "This playback has ended. Start it again.";
pub const LIVE_NOT_READY: &str = "The live stream isn't ready yet.";
pub const SEGMENT_MISSING: &str = "Part of this video is missing on the server.";
pub const SEGMENT_UNREADABLE: &str = "The server couldn't read part of this video.";

/// For the stable codes of `SessionError`.
pub fn for_code(code: &str) -> &'static str {
    match code {
        "transcode_stalled" => "Playback stalled. Try again, or check the file for damage.",
        "startup_stalled" => "Playback couldn't start. The source may be stuck or unavailable.",
        "source_disconnected" => "The live source disconnected.",
        "source_refused" => "The source stopped sending this video.",
        "probe_failed" => "The server couldn't read this file.",
        "no_fallback_encoder" => "No working video encoder is available on the server.",
        "transcode_failed" => "The server stopped converting this video.",
        _ => "Playback failed on the server.",
    }
}

pub fn failure(status: StatusCode, reason: &'static str) -> Response<Body> {
    (
        status,
        [
            (HEADER, reason),
            (header::CACHE_CONTROL.as_str(), "no-store"),
        ],
        reason,
    )
        .into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_reason_is_a_plain_sentence() {
        for code in [
            "transcode_stalled",
            "startup_stalled",
            "source_disconnected",
            "source_refused",
            "probe_failed",
            "no_fallback_encoder",
            "transcode_failed",
            "something_new",
        ] {
            let reason = for_code(code);
            assert!(reason.ends_with('.'), "{code}: {reason}");
            assert!(
                !reason.contains('_') && !reason.contains('\u{2014}'),
                "{code}: {reason}"
            );
        }
    }
}
