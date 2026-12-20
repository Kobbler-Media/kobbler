//! A look inside a video nobody has analysed yet: one still, or a few seconds of it.

use super::probe::ProbeError;
use std::path::Path;
use std::time::Duration;
use tokio::process::Command;
use tokio::sync::Semaphore;

const CLIP_SECS: &str = "20";
const CLIP_HEIGHT: u32 = 480;
const CLIP_TIMEOUT: Duration = Duration::from_secs(90);
const CLIPS_AT_ONCE: usize = 2;
const STILLS_AT_ONCE: usize = 4;
const STILL_TIMEOUT: Duration = Duration::from_secs(20);

static CLIPS: Semaphore = Semaphore::const_new(CLIPS_AT_ONCE);
static STILLS: Semaphore = Semaphore::const_new(STILLS_AT_ONCE);

/// The picture at `at` seconds as a JPEG. `None` when the file has none to show.
pub async fn still(path: &Path, at: f64, width: u32) -> Option<Vec<u8>> {
    let permit = STILLS.acquire().await.ok()?;
    let path = path.to_owned();
    let grab = tokio::task::spawn_blocking(move || {
        // Held by the work, which a timeout leaves running.
        let _permit = permit;
        let input = kob_ffmpeg::format::input::InputContext::open_path(&path).ok()?;
        kob_ffmpeg::thumbnails::extract_frames_sequential_from(
            input,
            at,
            1.0,
            0.5,
            Some(width as i32),
            4,
            true,
            None,
        )
        .ok()?
        .into_iter()
        .next()
        .map(|frame| frame.jpeg_data)
    });
    tokio::time::timeout(STILL_TIMEOUT, grab).await.ok()?.ok()?
}

/// About 20 seconds from `at` as an MP4 any browser plays, whatever the file is made of.
pub async fn clip(path: &Path, at: f64) -> Result<Vec<u8>, ProbeError> {
    let _permit = CLIPS.acquire().await.map_err(std::io::Error::other)?;
    let mut command = Command::new("ffmpeg");
    command
        .args(["-v", "error", "-nostdin", "-ss"])
        .arg(format!("{at:.3}"))
        .arg("-i")
        .arg(file_url(path))
        .args([
            "-t", CLIP_SECS, "-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn",
        ])
        .arg("-vf")
        .arg(format!(
            "scale=-2:'min({CLIP_HEIGHT},trunc(ih/2)*2)',format=yuv420p"
        ))
        .args(["-c:v", "libx264", "-preset", "ultrafast", "-crf", "26"])
        .args(["-c:a", "aac", "-ac", "2", "-b:a", "128k"])
        .args(["-movflags", "frag_keyframe+empty_moov+default_base_moof"])
        .args(["-f", "mp4", "pipe:1"])
        .kill_on_drop(true);
    let out = tokio::time::timeout(CLIP_TIMEOUT, kobbler_core::process::output(&mut command))
        .await
        .map_err(std::io::Error::other)??;
    if !out.status.success() || out.stdout.is_empty() {
        return Err(ProbeError::ExitError(
            out.status.code().unwrap_or(-1),
            String::from_utf8_lossy(&out.stderr).trim().to_string(),
        ));
    }
    Ok(out.stdout)
}

/// Marked as a file, so no name on disk reads as another of ffmpeg's protocols or an option.
fn file_url(path: &Path) -> std::ffi::OsString {
    let mut url = std::ffi::OsString::from("file:");
    url.push(path);
    url
}
