//! Directory watching for automatic book ingestion.
//!
//! Watches configured directories for new ebook files and adds them to the ingest queue
//! for processing. Supports both real-time filesystem events (via notify crate) and
//! fallback polling for network filesystems.

mod ingest;
mod service;

pub use ingest::{IngestEntitlements, IngestOptions, process_queue_item};
pub use service::{WatcherConfig, WatcherService};

use serde::{Deserialize, Serialize};

/// Ingestion mode for a watch directory.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum IngestMode {
    /// Automatically ingest new books into the library.
    Auto,
    /// Add new books to the ingest queue for manual approval.
    #[default]
    Manual,
}

impl From<&str> for IngestMode {
    fn from(s: &str) -> Self {
        match s.to_lowercase().as_str() {
            "auto" => IngestMode::Auto,
            _ => IngestMode::Manual,
        }
    }
}

impl IngestMode {
    pub fn as_str(&self) -> &'static str {
        match self {
            IngestMode::Auto => "auto",
            IngestMode::Manual => "manual",
        }
    }
}

/// File handling mode for ingested books.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum FileMode {
    /// Copy files to storage (default behavior).
    #[default]
    Copy,
    /// Serve files from their original location (symlink-like).
    Link,
}

impl From<&str> for FileMode {
    fn from(s: &str) -> Self {
        match s.to_lowercase().as_str() {
            "link" => FileMode::Link,
            _ => FileMode::Copy,
        }
    }
}

impl FileMode {
    pub fn as_str(&self) -> &'static str {
        match self {
            FileMode::Copy => "copy",
            FileMode::Link => "link",
        }
    }
}

/// Compute a SHA-256 content hash for a file.
pub async fn compute_content_hash(
    path: impl AsRef<std::path::Path>,
) -> Result<String, Box<dyn std::error::Error + Send + Sync>> {
    use sha2::{Digest, Sha256};
    let path = path.as_ref().to_owned();
    tokio::task::spawn_blocking(move || {
        use std::io::Read;
        let mut file = std::fs::File::open(path)?;
        let mut hasher = Sha256::new();
        let mut buf = vec![0u8; 1 << 20];
        loop {
            let n = file.read(&mut buf)?;
            if n == 0 {
                break;
            }
            hasher.update(&buf[..n]);
        }
        Ok::<_, Box<dyn std::error::Error + Send + Sync>>(hex::encode(hasher.finalize()))
    })
    .await?
}

/// Compute a fast content fingerprint for change detection and rename tracking.
///
/// Hashes the first 64KB and last 64KB of the file using xxh3-128, producing a
/// hex string. For files ≤ 64KB the entire file is hashed in one read. This is
/// "near free" I/O-wise (two small reads) while being effectively collision-proof
/// when scoped to a single media root.
pub fn compute_file_fingerprint(
    path: &std::path::Path,
) -> Result<String, Box<dyn std::error::Error + Send + Sync>> {
    use std::io::{Read, Seek, SeekFrom};

    const CHUNK: u64 = 65536;

    let mut file = std::fs::File::open(path)?;
    let len = file.metadata()?.len();

    let mut hasher = xxhash_rust::xxh3::Xxh3Default::new();
    let mut buf = [0u8; CHUNK as usize];

    // Read first 64KB (or entire file if smaller)
    let n = file.read(&mut buf)?;
    hasher.update(&buf[..n]);

    // Read last 64KB if file is larger than one chunk
    if len > CHUNK {
        file.seek(SeekFrom::End(-(CHUNK as i64)))?;
        let n = file.read(&mut buf)?;
        hasher.update(&buf[..n]);
    }

    Ok(format!("{:032x}", hasher.digest128()))
}
