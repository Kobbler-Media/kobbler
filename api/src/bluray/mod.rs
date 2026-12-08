//! Blu-ray discs as library items: decrypted images (`.iso`) and `BDMV`
//! folders. kobbler reads the disc's structure itself and hands ffmpeg one
//! playlist at a time; it never decrypts.

pub mod classify;
pub mod disc;
pub mod ingest;
pub mod mpls;
pub mod pictures;
mod probe;
pub mod thediscdb;
mod udf;

pub use disc::{Disc, DiscError, DiscScan, folder_of, is_disc};
pub use probe::{enrich, probe_playlist};

use std::path::{Path, PathBuf};

/// The disc title a playback session plays.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct DiscSource {
    pub playlist: i32,
    /// An image a disc-capable client can open itself; a BDMV folder is never
    /// one byte stream, so it is only ever remuxed.
    pub image: bool,
    /// The title that plays as the movie; any other is an extra, which has no
    /// chapters, skip markers or analysis of its own.
    pub main: bool,
}

/// What ffmpeg opens for a library file: the file itself, or one playlist of a disc.
pub fn media_input(path: &Path, disc_playlist: Option<i32>) -> PathBuf {
    match disc_playlist.and_then(|p| u32::try_from(p).ok()) {
        Some(playlist) => kob_ffmpeg::format::input::bluray_playlist(path, playlist),
        None => path.to_path_buf(),
    }
}
