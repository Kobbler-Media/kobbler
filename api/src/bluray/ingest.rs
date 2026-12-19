//! A disc's first look: which titles it has, what they are, and the probe of
//! the one that plays as the movie.

use super::classify;
use super::thediscdb;
use crate::ffmpeg::probe::ProbeResult;
use kobbler_db::repositories::disc_titles;
use kobbler_db::repositories::disc_titles::TitleKind;
use sqlx::PgPool;
use std::path::Path;
use tracing::{info, warn};
use uuid::Uuid;

pub enum Outcome {
    Probed(ProbeResult),
    /// Still under AACS: kobbler never decrypts, so it stays unplayable.
    Encrypted,
    Unreadable(String),
}

pub async fn scan_and_probe(
    pool: &PgPool,
    thediscdb_url: &str,
    movie_file_id: Uuid,
    path: &Path,
) -> Result<Outcome, String> {
    let disc_path = path.to_path_buf();
    let scan =
        match tokio::task::spawn_blocking(move || super::Disc::open(&disc_path)?.scan()).await {
            Ok(Ok(scan)) => scan,
            Ok(Err(e)) => return Ok(Outcome::Unreadable(e.to_string())),
            Err(e) => return Err(e.to_string()),
        };
    let known = match thediscdb::lookup(
        &kobbler_core::http::new_client(),
        thediscdb_url,
        &scan.content_hash,
    )
    .await
    {
        Ok(known) => known,
        Err(e) => {
            warn!(file_id = %movie_file_id, error = %e, "TheDiscDB lookup failed; guessing the titles");
            Vec::new()
        }
    };
    let titles = classify::titles(&scan.playlists, &known);
    info!(
        file_id = %movie_file_id,
        content_hash = %scan.content_hash,
        known = !known.is_empty(),
        titles = titles.len(),
        encrypted = scan.encrypted,
        "Scanned Blu-ray"
    );
    disc_titles::record_scan(pool, movie_file_id, &titles, scan.encrypted)
        .await
        .map_err(|e| format!("recording the disc's titles: {e}"))?;
    if scan.encrypted {
        return Ok(Outcome::Encrypted);
    }
    let Some(main) = titles.iter().find(|t| t.kind == TitleKind::Main) else {
        return Ok(Outcome::Unreadable("no title on the disc to play".into()));
    };
    let main = i32::try_from(main.playlist).map_err(|e| e.to_string())?;
    match super::probe_playlist(path, main).await {
        Ok(probe) => Ok(Outcome::Probed(probe)),
        Err(e) => Ok(Outcome::Unreadable(e.to_string())),
    }
}
