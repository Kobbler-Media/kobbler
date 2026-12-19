//! What a file or disc title is and holds, as the database and the players both name it.

use serde::Deserialize;
use serde::Serialize;
use std::path::Path;
use std::path::PathBuf;

/// Type of media being played.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MediaType {
    Movie,
    Episode,
    Recording,
}

impl MediaType {
    pub fn as_str(self) -> &'static str {
        match self {
            MediaType::Movie => "movie",
            MediaType::Episode => "episode",
            MediaType::Recording => "recording",
        }
    }
}

/// Fractions of the frame, so they hold at any resolution the file is played at.
#[derive(Debug, Clone, Copy, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct PictureArea {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl PictureArea {
    pub const FULL: PictureArea = PictureArea {
        x: 0.0,
        y: 0.0,
        width: 1.0,
        height: 1.0,
    };
}

/// A skip segment detected from chapter titles.
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ChapterSkipSegment {
    pub segment_type: String,
    pub start_seconds: f64,
    pub end_seconds: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChapterResponse {
    pub index: i32,
    pub title: Option<String>,
    pub start_seconds: f64,
    pub end_seconds: f64,
}

/// What ffmpeg opens for a library file: the file itself, or one playlist of a disc.
pub fn media_input(path: &Path, disc_playlist: Option<i32>) -> PathBuf {
    match disc_playlist.and_then(|p| u32::try_from(p).ok()) {
        Some(playlist) => kob_ffmpeg::format::input::bluray_playlist(path, playlist),
        None => path.to_path_buf(),
    }
}
