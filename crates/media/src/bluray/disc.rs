//! A Blu-ray disc as kobbler finds one: an image file or a folder holding
//! `BDMV/`. Reads what the library needs without touching the video.

use super::mpls::{self, Playlist};
use super::udf::{UdfError, UdfImage};
use md5::{Digest, Md5};
use std::path::{Path, PathBuf};

#[derive(Debug, thiserror::Error)]
pub enum DiscError {
    #[error(transparent)]
    Udf(#[from] UdfError),
    #[error("I/O reading the disc: {0}")]
    Io(#[from] std::io::Error),
    #[error(transparent)]
    Playlist(#[from] mpls::MplsError),
    #[error("no BDMV folder")]
    NotBluray,
}

enum Root {
    Image(UdfImage),
    Folder(PathBuf),
}

pub struct Disc {
    root: Root,
}

#[derive(Debug)]
pub struct DiscScan {
    /// TheDiscDB's ContentHash: MD5 of the `BDMV/STREAM` file sizes, as
    /// little-endian i64s in file name order.
    pub content_hash: String,
    /// Still under AACS: unplayable, since kobbler never decrypts.
    pub encrypted: bool,
    pub playlists: Vec<(u32, Playlist)>,
}

/// The disc folder a path inside a `BDMV` tree belongs to.
pub fn folder_of(path: &Path) -> Option<PathBuf> {
    path.ancestors()
        .find(|a| {
            a.file_name()
                .is_some_and(|n| n.eq_ignore_ascii_case("BDMV"))
        })
        .and_then(Path::parent)
        .map(Path::to_path_buf)
}

/// An image file, or a folder holding `BDMV/index.bdmv`.
pub fn is_disc(path: &Path) -> bool {
    if path.is_dir() {
        return path.join("BDMV").join("index.bdmv").is_file();
    }
    is_image(path)
}

/// By its name alone, so a file that is not mounted can be asked about.
pub fn is_image(path: &Path) -> bool {
    path.extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("iso"))
}

impl Disc {
    pub fn open(path: &Path) -> Result<Self, DiscError> {
        let root = if path.is_dir() {
            Root::Folder(path.to_path_buf())
        } else {
            Root::Image(UdfImage::open(path)?)
        };
        let disc = Self { root };
        if disc.list("BDMV/PLAYLIST")?.is_empty() {
            return Err(DiscError::NotBluray);
        }
        Ok(disc)
    }

    pub fn scan(&self) -> Result<DiscScan, DiscError> {
        let mut streams = self.list("BDMV/STREAM")?;
        streams.retain(|(name, _)| name.to_ascii_lowercase().ends_with(".m2ts"));
        streams.sort();
        let sizes: Vec<u8> = streams
            .iter()
            .flat_map(|(_, size)| (*size as i64).to_le_bytes())
            .collect();
        let content_hash = hex::encode_upper(Md5::digest(&sizes));

        let encrypted = match streams.iter().max_by_key(|(_, size)| *size) {
            Some((name, _)) => {
                is_encrypted(&self.read_prefix(&format!("BDMV/STREAM/{name}"), ALIGNED_UNIT)?)
            }
            None => false,
        };

        let mut playlists = Vec::new();
        for (name, _) in self.list("BDMV/PLAYLIST")? {
            let Some(number) = name
                .strip_suffix(".mpls")
                .and_then(|n| n.parse::<u32>().ok())
            else {
                continue;
            };
            let data = self.read(&format!("BDMV/PLAYLIST/{name}"))?;
            match mpls::parse(&data) {
                Ok(playlist) => playlists.push((number, playlist)),
                Err(e) => {
                    tracing::debug!(playlist = %name, error = %e, "skipping unreadable playlist")
                }
            }
        }
        playlists.sort_by_key(|(n, _)| *n);
        Ok(DiscScan {
            content_hash,
            encrypted,
            playlists,
        })
    }

    pub fn playlist(&self, number: u32) -> Result<Playlist, DiscError> {
        Ok(mpls::parse(
            &self.read(&format!("BDMV/PLAYLIST/{number:05}.mpls"))?,
        )?)
    }

    fn list(&self, dir: &str) -> Result<Vec<(String, u64)>, DiscError> {
        match &self.root {
            Root::Image(image) => match image.list(dir) {
                Ok(entries) => Ok(entries.into_iter().map(|e| (e.name, e.size)).collect()),
                Err(UdfError::NotFound(_)) => Err(DiscError::NotBluray),
                Err(e) => Err(e.into()),
            },
            Root::Folder(root) => {
                let read = match std::fs::read_dir(root.join(dir)) {
                    Ok(read) => read,
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                        return Err(DiscError::NotBluray);
                    }
                    Err(e) => return Err(e.into()),
                };
                let mut out = Vec::new();
                for entry in read {
                    let entry = entry?;
                    out.push((
                        entry.file_name().to_string_lossy().into_owned(),
                        entry.metadata()?.len(),
                    ));
                }
                Ok(out)
            }
        }
    }

    fn read(&self, path: &str) -> Result<Vec<u8>, DiscError> {
        match &self.root {
            Root::Image(image) => Ok(image.read(path)?),
            Root::Folder(root) => Ok(std::fs::read(root.join(path))?),
        }
    }

    fn read_prefix(&self, path: &str, len: usize) -> Result<Vec<u8>, DiscError> {
        match &self.root {
            Root::Image(image) => Ok(image.read_prefix(path, len)?),
            Root::Folder(root) => {
                use std::io::Read;
                let mut buf = Vec::with_capacity(len);
                std::fs::File::open(root.join(path))?
                    .take(len as u64)
                    .read_to_end(&mut buf)?;
                Ok(buf)
            }
        }
    }
}

const SOURCE_PACKET: usize = 192;
const ALIGNED_UNIT: usize = 32 * SOURCE_PACKET;

/// AACS encrypts each 6144-byte aligned unit after its first 16 bytes, so in an
/// encrypted unit only the first packet's sync byte survives.
fn is_encrypted(unit: &[u8]) -> bool {
    let packets = unit.len() / SOURCE_PACKET;
    packets > 1 && (1..packets).any(|p| unit[p * SOURCE_PACKET + 4] != 0x47)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn clear_unit() -> Vec<u8> {
        let mut unit = vec![0; ALIGNED_UNIT];
        for p in 0..32 {
            unit[p * SOURCE_PACKET + 4] = 0x47;
        }
        unit
    }

    #[test]
    fn a_clear_unit_is_not_encrypted() {
        assert!(!is_encrypted(&clear_unit()));
    }

    #[test]
    fn a_unit_scrambled_past_its_first_16_bytes_is_encrypted() {
        let mut unit = clear_unit();
        for b in &mut unit[16..] {
            *b ^= 0x5a;
        }
        assert!(is_encrypted(&unit));
    }
}
