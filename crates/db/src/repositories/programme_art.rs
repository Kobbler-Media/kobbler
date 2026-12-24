//! TMDB matches for programme titles, and the measured colour of guide artwork.

use sqlx::PgPool;

use super::Result;

#[derive(Debug, Clone)]
pub struct TitleArt {
    pub title_key: String,
    pub media_type: Option<String>,
    pub tmdb_id: Option<i32>,
    pub title: Option<String>,
    pub popularity: Option<f32>,
    pub image_url: Option<String>,
    pub poster_url: Option<String>,
    pub genres: Vec<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct TitleMatch {
    pub title_key: String,
    pub media_type: Option<&'static str>,
    pub tmdb_id: Option<i32>,
    pub title: Option<String>,
    pub popularity: Option<f32>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Tint {
    pub hue: i16,
    pub saturation: i16,
}

pub async fn by_keys(pool: &PgPool, keys: &[String]) -> Result<Vec<TitleArt>> {
    Ok(sqlx::query_as!(
        TitleArt,
        "SELECT title_key, media_type, tmdb_id, title, popularity, image_url, poster_url, genres
         FROM programme_titles WHERE title_key = ANY($1) AND tmdb_id IS NOT NULL",
        keys,
    )
    .fetch_all(pool)
    .await?)
}

pub async fn tints(pool: &PgPool, urls: &[String]) -> Result<Vec<(String, Tint)>> {
    let rows = sqlx::query!(
        r#"SELECT url, hue AS "hue!", saturation AS "saturation!" FROM art_tints
           WHERE url = ANY($1) AND hue IS NOT NULL AND saturation IS NOT NULL"#,
        urls,
    )
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| {
            let tint = Tint {
                hue: r.hue,
                saturation: r.saturation,
            };
            (r.url, tint)
        })
        .collect())
}

/// Every title a guide could show from here on.
pub async fn guide_titles(pool: &PgPool) -> Result<Vec<String>> {
    Ok(sqlx::query_scalar!(
        r#"SELECT title AS "title!" FROM livetv_guide WHERE end_time > NOW()
           UNION
           SELECT title FROM iptv_epg WHERE stop_time > NOW() AND title IS NOT NULL"#,
    )
    .fetch_all(pool)
    .await?)
}

pub struct KnownTitle {
    pub media_type: String,
    pub tmdb_id: i32,
    pub original_title: String,
    pub title: Option<String>,
    pub popularity: f32,
}

pub async fn known_titles(pool: &PgPool) -> Result<Vec<KnownTitle>> {
    Ok(sqlx::query_as!(
        KnownTitle,
        "SELECT media_type, tmdb_id, original_title, title, popularity FROM tmdb_titles",
    )
    .fetch_all(pool)
    .await?)
}

/// Records what each title matched. Art already fetched survives unless the match changed.
pub async fn save_matches(pool: &PgPool, matches: &[TitleMatch]) -> Result<()> {
    let keys: Vec<String> = matches.iter().map(|m| m.title_key.clone()).collect();
    let media: Vec<Option<String>> = matches
        .iter()
        .map(|m| m.media_type.map(str::to_string))
        .collect();
    let ids: Vec<Option<i32>> = matches.iter().map(|m| m.tmdb_id).collect();
    let titles: Vec<Option<String>> = matches.iter().map(|m| m.title.clone()).collect();
    let popularity: Vec<Option<f32>> = matches.iter().map(|m| m.popularity).collect();
    sqlx::query!(
        r#"
        INSERT INTO programme_titles (title_key, media_type, tmdb_id, popularity, title)
        SELECT * FROM UNNEST($1::text[], $2::text[], $3::int[], $4::real[], $5::text[])
        ON CONFLICT (title_key) DO UPDATE SET
            media_type = EXCLUDED.media_type,
            tmdb_id = EXCLUDED.tmdb_id,
            popularity = EXCLUDED.popularity,
            title = EXCLUDED.title,
            image_url = CASE WHEN (programme_titles.media_type, programme_titles.tmdb_id)
                IS NOT DISTINCT FROM (EXCLUDED.media_type, EXCLUDED.tmdb_id)
                THEN programme_titles.image_url END,
            poster_url = CASE WHEN (programme_titles.media_type, programme_titles.tmdb_id)
                IS NOT DISTINCT FROM (EXCLUDED.media_type, EXCLUDED.tmdb_id)
                THEN programme_titles.poster_url END,
            art_checked_at = CASE WHEN (programme_titles.media_type, programme_titles.tmdb_id)
                IS NOT DISTINCT FROM (EXCLUDED.media_type, EXCLUDED.tmdb_id)
                THEN programme_titles.art_checked_at END,
            genres = CASE WHEN (programme_titles.media_type, programme_titles.tmdb_id)
                IS NOT DISTINCT FROM (EXCLUDED.media_type, EXCLUDED.tmdb_id)
                THEN programme_titles.genres ELSE '{}' END
        "#,
        &keys,
        &media as &[Option<String>],
        &ids as &[Option<i32>],
        &popularity as &[Option<f32>],
        &titles as &[Option<String>],
    )
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn prune_titles(pool: &PgPool, keep: &[String]) -> Result<u64> {
    Ok(sqlx::query!(
        "DELETE FROM programme_titles p
         WHERE NOT EXISTS (SELECT 1 FROM UNNEST($1::text[]) k WHERE k = p.title_key)
           AND (p.art_checked_at IS NULL OR p.art_checked_at < NOW() - INTERVAL '30 days')",
        keep,
    )
    .execute(pool)
    .await?
    .rows_affected())
}

/// Matched titles whose art has not been asked for in a month, best known first.
pub async fn titles_wanting_art(pool: &PgPool, limit: i64) -> Result<Vec<(String, String, i32)>> {
    let rows = sqlx::query!(
        r#"SELECT title_key, media_type AS "media_type!", tmdb_id AS "tmdb_id!"
           FROM programme_titles
           WHERE tmdb_id IS NOT NULL
             AND (art_checked_at IS NULL OR art_checked_at < NOW() - INTERVAL '30 days')
           ORDER BY art_checked_at NULLS FIRST, popularity DESC
           LIMIT $1"#,
        limit,
    )
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| (r.title_key, r.media_type, r.tmdb_id))
        .collect())
}

pub async fn save_art(
    pool: &PgPool,
    title_key: &str,
    image_url: Option<&str>,
    poster_url: Option<&str>,
    genres: &[String],
) -> Result<()> {
    sqlx::query!(
        "UPDATE programme_titles
         SET image_url = $2, poster_url = $3, genres = $4, art_checked_at = NOW()
         WHERE title_key = $1",
        title_key,
        image_url,
        poster_url,
        genres,
    )
    .execute(pool)
    .await?;
    Ok(())
}

/// Artwork no one has measured. One that could not be read is tried again a week later.
pub async fn urls_wanting_tint(pool: &PgPool, limit: i64) -> Result<Vec<String>> {
    Ok(sqlx::query_scalar!(
        r#"SELECT u.url AS "url!" FROM (
               SELECT image_url AS url, 0 AS rank FROM livetv_guide
               WHERE image_url IS NOT NULL AND end_time > NOW()
               UNION
               SELECT image_url, 1 FROM programme_titles WHERE image_url IS NOT NULL
           ) u
           LEFT JOIN art_tints t ON t.url = u.url
           WHERE t.url IS NULL OR (t.hue IS NULL AND t.measured_at < NOW() - INTERVAL '7 days')
           GROUP BY u.url
           ORDER BY MIN(u.rank), u.url
           LIMIT $1"#,
        limit,
    )
    .fetch_all(pool)
    .await?)
}

pub async fn save_tint(pool: &PgPool, url: &str, tint: Option<Tint>) -> Result<()> {
    sqlx::query!(
        "INSERT INTO art_tints (url, hue, saturation) VALUES ($1, $2, $3)
         ON CONFLICT (url) DO UPDATE
         SET hue = EXCLUDED.hue, saturation = EXCLUDED.saturation, measured_at = NOW()",
        url,
        tint.map(|t| t.hue),
        tint.map(|t| t.saturation),
    )
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn prune_tints(pool: &PgPool) -> Result<u64> {
    Ok(sqlx::query!(
        "DELETE FROM art_tints t
         WHERE t.measured_at < NOW() - INTERVAL '30 days'
           AND NOT EXISTS (SELECT 1 FROM livetv_guide g WHERE g.image_url = t.url)
           AND NOT EXISTS (SELECT 1 FROM programme_titles p WHERE p.image_url = t.url)",
    )
    .execute(pool)
    .await?
    .rows_affected())
}
