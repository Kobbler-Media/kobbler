use std::path::{Path, PathBuf};

use kob_ffmpeg::remux::{ChapterMark, RemuxOptions};
use tokio::fs;
use tokio::io::AsyncWriteExt;

pub struct Marker {
    pub title: String,
    pub file: PathBuf,
    pub duration_ms: u64,
}

pub struct Tags {
    pub title: String,
    pub author: Option<String>,
}

pub const NARRATOR: &str = "Full cast";

/// The probe that reads the m4b back on import takes `composer` as the
/// narrator only when it differs from the author (`album_artist`).
fn tags(tags: &Tags) -> Vec<(&'static str, String)> {
    let mut out = vec![("title", tags.title.clone()), ("album", tags.title.clone())];
    if let Some(author) = &tags.author {
        out.push(("artist", author.clone()));
        out.push(("album_artist", author.clone()));
    }
    out.push(("composer", NARRATOR.to_string()));
    out.push(("genre", "Audiobook".to_string()));
    out
}

fn chapters(markers: &[Marker]) -> Vec<ChapterMark> {
    let mut start = 0;
    markers
        .iter()
        .map(|m| {
            let end = start + m.duration_ms as i64;
            let chapter = ChapterMark {
                start_ms: start,
                end_ms: end,
                title: m.title.clone(),
            };
            start = end;
            chapter
        })
        .collect()
}

/// ADTS frames stand alone, so the chapters join by plain concatenation and
/// the whole book is remuxed once, without re-encoding.
pub async fn mux(tags: &Tags, markers: &[Marker], work: &Path, out: &Path) -> Result<(), String> {
    let joined = work.join("book.aac");
    let err = |e: std::io::Error| e.to_string();
    let mut whole = fs::File::create(&joined).await.map_err(err)?;
    for m in markers {
        let bytes = fs::read(&m.file).await.map_err(err)?;
        whole.write_all(&bytes).await.map_err(err)?;
    }
    whole.flush().await.map_err(err)?;
    drop(whole);

    let tag_values = self::tags(tags);
    let chapters = chapters(markers);
    let (input, output) = (joined.clone(), out.to_path_buf());
    let muxed = tokio::task::spawn_blocking(move || {
        let tags: Vec<(&str, &str)> = tag_values.iter().map(|(k, v)| (*k, v.as_str())).collect();
        kob_ffmpeg::remux::remux_with(
            &input,
            &output,
            &RemuxOptions {
                format: Some("ipod"),
                muxer_options: &[("movflags", "+faststart")],
                tags: &tags,
                chapters: &chapters,
                ..RemuxOptions::default()
            },
            None,
        )
    })
    .await
    .map_err(|e| e.to_string())?;
    let _ = fs::remove_file(&joined).await;
    if let Err(e) = muxed {
        let _ = fs::remove_file(out).await;
        return Err(format!("muxing the m4b failed: {e}"));
    }
    Ok(())
}
