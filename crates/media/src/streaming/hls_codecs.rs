//! The `CODECS` attribute of a playlist whose video is copied.

use crate::streaming::decision::{AudioMode, VideoMode, normalize_codec};
use crate::streaming::session::PlaybackSession;

impl PlaybackSession {
    /// Named only for copied video that is not H.264: a Cast receiver takes an unnamed
    /// stream for H.264 and fails on its first segment. `None` when any part is unknown,
    /// since a half-named stream loses the part left out.
    pub fn hls_codecs(&self) -> Option<String> {
        if self.force_video_transcode || self.decision.video_mode != VideoMode::Copy {
            return None;
        }
        let tall = self.source_resolution.1 > 1080;
        let video = match (normalize_codec(&self.video_codec), tall) {
            ("hevc", false) => "hvc1.1.6.L120.90",
            ("hevc", true) => "hvc1.1.6.L150.90",
            ("vp9", false) => "vp09.00.40.08",
            ("vp9", true) => "vp09.00.50.08",
            _ => return None,
        };
        Some(format!("{video},{}", self.hls_audio_codec()?))
    }

    fn hls_audio_codec(&self) -> Option<&'static str> {
        if matches!(self.decision.audio_mode, AudioMode::Transcode { .. }) {
            return Some("mp4a.40.2");
        }
        let track = self
            .audio_metas
            .iter()
            .find(|a| a.stream_index == self.decision.audio_stream_index)?;
        match normalize_codec(&track.codec) {
            "aac" => Some("mp4a.40.2"),
            "ac3" => Some("ac-3"),
            "eac3" => Some("ec-3"),
            "opus" => Some("opus"),
            "flac" => Some("fLaC"),
            _ => None,
        }
    }
}
