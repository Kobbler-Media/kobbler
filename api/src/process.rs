//! Child processes started off the runtime workers.
//!
//! `tokio::process::Command` forks and execs synchronously inside the poll that starts it.
//! That is quick until the host is short of memory or the API's address space is large:
//! the watchdog caught a worker 1.1 s in `kernel_clone` starting ffmpeg. These start the
//! child on the blocking pool and wait for it asynchronously as before.
//!
//! Each takes the command out of `cmd`, leaving a blank one, so a builder chain can be
//! passed straight in.

use std::future::Future;
use std::io;
use std::process::{ExitStatus, Output, Stdio};

use tokio::process::{Child, Command};

/// [`Command::spawn`], with the same stdio defaults (inherited).
pub fn spawn(cmd: &mut Command) -> impl Future<Output = io::Result<Child>> + Send + 'static {
    let mut owned = std::mem::replace(cmd, Command::new(""));
    async move {
        tokio::task::spawn_blocking(move || owned.spawn())
            .await
            .map_err(io::Error::other)?
    }
}

/// [`Command::status`]: stdio inherited unless the command sets it.
pub fn status(cmd: &mut Command) -> impl Future<Output = io::Result<ExitStatus>> + Send + 'static {
    let child = spawn(cmd);
    async move { child.await?.wait().await }
}

/// [`Command::output`]: stdin is null and stdout and stderr are captured, whatever the
/// command set.
pub fn output(cmd: &mut Command) -> impl Future<Output = io::Result<Output>> + Send + 'static {
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let child = spawn(cmd);
    async move { child.await?.wait_with_output().await }
}
