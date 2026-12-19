//! `kobbler_core::process` starts children on the blocking pool; they must behave as the
//! `tokio::process::Command` methods they stand in for.

use kobbler_core::process;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

#[tokio::test]
async fn output_captures_stdout_and_stderr() {
    let out = process::output(Command::new("sh").args(["-c", "echo out; echo err >&2; exit 3"]))
        .await
        .unwrap();
    assert_eq!(out.stdout, b"out\n");
    assert_eq!(out.stderr, b"err\n");
    assert_eq!(out.status.code(), Some(3));
}

#[tokio::test]
async fn output_gives_the_child_a_closed_stdin() {
    let out = process::output(&mut Command::new("cat")).await.unwrap();
    assert!(out.status.success());
    assert!(out.stdout.is_empty());
}

#[tokio::test]
async fn status_reports_the_exit_code() {
    let ok = process::status(&mut Command::new("true")).await.unwrap();
    let failed = process::status(&mut Command::new("false")).await.unwrap();
    assert!(ok.success());
    assert!(!failed.success());
}

#[tokio::test]
async fn spawn_keeps_the_commands_stdio() {
    let mut child = process::spawn(
        Command::new("cat")
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped()),
    )
    .await
    .unwrap();
    let mut stdin = child.stdin.take().unwrap();
    stdin.write_all(b"piped").await.unwrap();
    drop(stdin);
    let out = child.wait_with_output().await.unwrap();
    assert_eq!(out.stdout, b"piped");
}

#[tokio::test]
async fn spawn_reports_a_missing_binary() {
    let err = process::spawn(&mut Command::new("/nonexistent/kobbler-test-binary"))
        .await
        .unwrap_err();
    assert_eq!(err.kind(), std::io::ErrorKind::NotFound);
}
