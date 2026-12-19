//! A dropped `AsyncFile` must not close in the dropping thread: on the CIFS library a close
//! is a NAS round trip, and doing it on a runtime worker stalled the API for 7 s.

use std::os::fd::AsRawFd;
use std::path::PathBuf;

use kobbler_core::async_file::AsyncFile;
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};

fn open_fd_target(fd: i32) -> Option<PathBuf> {
    std::fs::read_link(format!("/proc/self/fd/{fd}")).ok()
}

#[test]
fn drop_closes_on_the_blocking_pool_not_inline() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("media.bin");
    std::fs::write(&path, b"0123456789").unwrap();

    let rt = tokio::runtime::Builder::new_current_thread()
        .max_blocking_threads(1)
        .enable_all()
        .build()
        .unwrap();

    rt.block_on(async {
        let file = AsyncFile::open(&path).await.unwrap();
        let fd = file.as_raw_fd();
        assert_eq!(open_fd_target(fd).as_deref(), Some(path.as_path()));

        // Hold the only blocking thread so a queued close cannot run yet.
        let (release, held) = std::sync::mpsc::channel::<()>();
        let occupant = tokio::task::spawn_blocking(move || held.recv().ok());

        drop(file);
        assert_eq!(
            open_fd_target(fd).as_deref(),
            Some(path.as_path()),
            "the descriptor was closed in the dropping thread"
        );

        release.send(()).unwrap();
        occupant.await.unwrap();
        // The pool runs its queue in order, so this follows the close.
        tokio::task::spawn_blocking(|| ()).await.unwrap();
        assert_ne!(
            open_fd_target(fd).as_deref(),
            Some(path.as_path()),
            "the descriptor was never closed"
        );
    });
}

#[tokio::test]
async fn reads_writes_and_seeks_like_a_tokio_file() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("out.bin");

    let mut out = AsyncFile::create(&path).await.unwrap();
    out.write_all(b"hello world").await.unwrap();
    out.flush().await.unwrap();
    drop(out);

    let mut file = AsyncFile::open(&path).await.unwrap();
    assert_eq!(file.metadata().await.unwrap().len(), 11);
    file.seek(std::io::SeekFrom::Start(6)).await.unwrap();
    let mut tail = String::new();
    file.take(3).read_to_string(&mut tail).await.unwrap();
    assert_eq!(tail, "wor");
}

#[test]
fn drop_outside_a_runtime_closes_inline() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("media.bin");
    std::fs::write(&path, b"x").unwrap();

    let rt = tokio::runtime::Runtime::new().unwrap();
    let file = rt.block_on(AsyncFile::open(&path)).unwrap();
    let fd = file.as_raw_fd();
    drop(file);
    assert_ne!(open_fd_target(fd).as_deref(), Some(path.as_path()));
}
