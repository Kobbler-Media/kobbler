//! A tokio file that closes on the blocking pool.
//!
//! `tokio::fs::File` runs open, read, write and seek on the blocking pool but closes inline in
//! whichever thread drops it. On the CIFS-mounted library `close()` is a round trip to the NAS
//! (and flushes dirty pages for a written file), so a dropped response body or ingest file
//! froze a runtime worker for seconds: the watchdog caught 7 s in `close` → `wait_for_response`.
//! Use this for any file that may live on a network mount.

use std::io;
use std::ops::{Deref, DerefMut};
use std::path::Path;
use std::pin::Pin;
use std::task::{Context, Poll};

use tokio::io::{AsyncRead, AsyncSeek, AsyncWrite, ReadBuf};

#[derive(Debug)]
pub struct AsyncFile(Option<tokio::fs::File>);

impl AsyncFile {
    pub async fn open(path: impl AsRef<Path>) -> io::Result<Self> {
        tokio::fs::File::open(path).await.map(Self::from)
    }

    pub async fn create(path: impl AsRef<Path>) -> io::Result<Self> {
        tokio::fs::File::create(path).await.map(Self::from)
    }

    /// Hands back the tokio file, whose close is then the caller's to place.
    pub fn into_inner(mut self) -> tokio::fs::File {
        self.0.take().expect("file present until drop")
    }

    fn file(&mut self) -> Pin<&mut tokio::fs::File> {
        Pin::new(self.0.as_mut().expect("file present until drop"))
    }
}

impl From<tokio::fs::File> for AsyncFile {
    fn from(file: tokio::fs::File) -> Self {
        Self(Some(file))
    }
}

impl Deref for AsyncFile {
    type Target = tokio::fs::File;

    fn deref(&self) -> &tokio::fs::File {
        self.0.as_ref().expect("file present until drop")
    }
}

impl DerefMut for AsyncFile {
    fn deref_mut(&mut self) -> &mut tokio::fs::File {
        self.0.as_mut().expect("file present until drop")
    }
}

impl Drop for AsyncFile {
    fn drop(&mut self) {
        let Some(file) = self.0.take() else { return };
        // Outside a runtime there is no worker to protect; `file` closes inline on return.
        if let Ok(handle) = tokio::runtime::Handle::try_current() {
            // The whole tokio file moves, not its std half: an operation still in flight
            // holds a second reference to the descriptor, and whichever drops last closes it.
            handle.spawn_blocking(move || drop(file));
        }
    }
}

impl AsyncRead for AsyncFile {
    fn poll_read(
        self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &mut ReadBuf<'_>,
    ) -> Poll<io::Result<()>> {
        self.get_mut().file().poll_read(cx, buf)
    }
}

impl AsyncWrite for AsyncFile {
    fn poll_write(
        self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &[u8],
    ) -> Poll<io::Result<usize>> {
        self.get_mut().file().poll_write(cx, buf)
    }

    fn poll_flush(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        self.get_mut().file().poll_flush(cx)
    }

    fn poll_shutdown(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<()>> {
        self.get_mut().file().poll_shutdown(cx)
    }
}

impl AsyncSeek for AsyncFile {
    fn start_seek(self: Pin<&mut Self>, position: io::SeekFrom) -> io::Result<()> {
        self.get_mut().file().start_seek(position)
    }

    fn poll_complete(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<io::Result<u64>> {
        self.get_mut().file().poll_complete(cx)
    }
}
