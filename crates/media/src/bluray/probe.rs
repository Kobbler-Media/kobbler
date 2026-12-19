//! ffmpeg's view of one playlist, completed from the playlist file.

use super::classify;
use super::disc::{Disc, DiscError};
use super::mpls::{Playlist, StreamKind};
use crate::ffmpeg::probe::{ChapterInfo, ProbeResult};
use std::path::Path;

#[derive(Debug, thiserror::Error)]
pub enum ProbeError {
    #[error(transparent)]
    Disc(#[from] DiscError),
    #[error(transparent)]
    Ffmpeg(#[from] crate::ffmpeg::probe::ProbeError),
}

pub async fn probe_playlist(disc: &Path, playlist: i32) -> Result<ProbeResult, ProbeError> {
    let path = disc.to_path_buf();
    let number = u32::try_from(playlist).map_err(|_| DiscError::NotBluray)?;
    let parsed = tokio::task::spawn_blocking(move || Disc::open(&path)?.playlist(number))
        .await
        .map_err(|e| DiscError::Io(std::io::Error::other(e)))??;
    let probe =
        crate::ffmpeg::probe::probe(&kobbler_db::media_types::media_input(disc, Some(playlist)))
            .await?;
    Ok(enrich(probe, &parsed))
}

/// ffmpeg's `bluray:` input reports no languages and no chapters, and shows a
/// TrueHD track's AC-3 core as a second stream on the same PID. The playlist
/// has the languages and chapters, keyed by PID.
pub fn enrich(mut probe: ProbeResult, playlist: &Playlist) -> ProbeResult {
    let language = |kind: StreamKind, pid: i64| {
        playlist
            .streams
            .iter()
            .find(|s| s.kind == kind && i64::from(s.pid) == pid)
            .and_then(|s| s.language.clone())
    };
    let mut seen = Vec::new();
    probe.audio_streams.retain(|a| {
        let first = !seen.contains(&a.id);
        seen.push(a.id);
        first
    });
    for a in &mut probe.audio_streams {
        a.language = language(StreamKind::Audio, a.id).or(a.language.take());
    }
    for s in &mut probe.subtitle_streams {
        s.language = language(StreamKind::Subtitle, s.id).or(s.language.take());
    }

    let duration = playlist.duration_secs();
    let starts = classify::chapters(playlist);
    if starts.len() > 1 {
        probe.chapters = starts
            .iter()
            .enumerate()
            .map(|(i, &start)| ChapterInfo {
                index: i as i32,
                title: Some(format!("Chapter {}", i + 1)),
                start_seconds: start,
                end_seconds: starts.get(i + 1).copied().unwrap_or(duration),
            })
            .collect();
    }
    probe.format.duration_seconds = Some(duration);
    probe
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bluray::mpls::{PlayItem, Stream};
    use crate::ffmpeg::probe::{AudioStream, FormatInfo, SubtitleStream};

    fn audio(index: i32, id: i64, codec: &str) -> AudioStream {
        AudioStream {
            index,
            id,
            codec: codec.into(),
            channels: 8,
            sample_rate: None,
            bitrate_kbps: None,
            language: None,
            title: None,
            is_default: false,
        }
    }

    fn playlist() -> Playlist {
        let stream = |kind, pid, language: &str| Stream {
            kind,
            pid,
            coding_type: 0,
            language: Some(language.into()),
        };
        Playlist {
            items: vec![PlayItem {
                clip: "00800".into(),
                in_ticks: 27_000_000,
                out_ticks: 27_000_000 + 100 * 45_000,
            }],
            streams: vec![
                stream(StreamKind::Audio, 0x1100, "eng"),
                stream(StreamKind::Audio, 0x1101, "fra"),
                stream(StreamKind::Subtitle, 0x1200, "deu"),
            ],
            chapters: vec![0.0, 40.0, 99.95],
        }
    }

    fn probe() -> ProbeResult {
        ProbeResult {
            format: FormatInfo {
                format_name: "mpegts".into(),
                duration_seconds: Some(100.4),
                bit_rate_kbps: None,
                size_bytes: None,
            },
            video_streams: Vec::new(),
            audio_streams: vec![
                audio(1, 0x1100, "truehd"),
                audio(2, 0x1100, "ac3"),
                audio(3, 0x1101, "ac3"),
            ],
            subtitle_streams: vec![SubtitleStream {
                index: 4,
                id: 0x1200,
                codec: "hdmv_pgs_subtitle".into(),
                language: None,
                title: None,
                is_default: false,
                is_forced: false,
                is_hearing_impaired: false,
            }],
            chapters: Vec::new(),
        }
    }

    #[test]
    fn one_audio_track_per_pid_with_the_playlist_languages() {
        let enriched = enrich(probe(), &playlist());
        let audio: Vec<_> = enriched
            .audio_streams
            .iter()
            .map(|a| (a.index, a.codec.as_str(), a.language.as_deref()))
            .collect();
        assert_eq!(
            audio,
            vec![(1, "truehd", Some("eng")), (3, "ac3", Some("fra"))]
        );
        assert_eq!(
            enriched.subtitle_streams[0].language.as_deref(),
            Some("deu")
        );
    }

    #[test]
    fn chapters_and_duration_come_from_the_playlist() {
        let enriched = enrich(probe(), &playlist());
        let chapters: Vec<_> = enriched
            .chapters
            .iter()
            .map(|c| (c.start_seconds, c.end_seconds))
            .collect();
        assert_eq!(chapters, vec![(0.0, 40.0), (40.0, 100.0)]);
        assert_eq!(enriched.format.duration_seconds, Some(100.0));
    }
}
