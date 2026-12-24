//! Artwork, genres and colour for guide programmes. The feeds give a title and little else,
//! so a job matches titles against the local TMDB list, fetches art for the matches and
//! measures each picture once; requests only ever read what it stored.

use std::collections::{HashMap, HashSet};
use std::io::Cursor;

use futures::StreamExt;
use image::ImageReader;
use kobbler_core::programme_title::key;
use kobbler_db::repositories::Result as DbResult;
use kobbler_db::repositories::programme_art::{
    self as repo, KnownTitle, Tint, TitleArt, TitleMatch,
};
use serde::Serialize;
use sqlx::PgPool;
use tokio_util::sync::CancellationToken;
use tracing::debug;

use crate::discover_art::art_url;
use crate::video_metadata::VideoMetadataProvider;
use crate::video_metadata::tmdb::TmdbProvider;

const AT_ONCE: usize = 8;

/// Words that title a slot rather than a show, though TMDB has something by each name.
const GENERIC: [&str; 34] = [
    "news",
    "movie",
    "movies",
    "film",
    "cinema",
    "sport",
    "sports",
    "music",
    "live",
    "show",
    "tv",
    "program",
    "programme",
    "football",
    "soccer",
    "golf",
    "cricket",
    "tennis",
    "basketball",
    "baseball",
    "hockey",
    "rugby",
    "boxing",
    "snooker",
    "darts",
    "cycling",
    "weather",
    "series",
    "documentary",
    "tobeannounced",
    "tba",
    "unknownshow",
    "teleshopping",
    "offair",
];

/// How much better known a title must be than its namesakes to be taken for the one on air.
const CLEAR_LEAD: f32 = 2.0;

pub fn match_titles(titles: &[String], known: &[KnownTitle]) -> Vec<TitleMatch> {
    let mut wanted: HashMap<String, Option<(&KnownTitle, f32)>> = titles
        .iter()
        .map(|t| key(t))
        .filter(|k| !k.is_empty())
        .map(|k| (k, None))
        .collect();
    for t in known {
        let names: HashSet<String> = [Some(&t.original_title), t.title.as_ref()]
            .into_iter()
            .flatten()
            .map(|n| key(n))
            .collect();
        for name in names {
            let Some(slot) = wanted.get_mut(&name) else {
                continue;
            };
            *slot = Some(match *slot {
                None => (t, 0.0),
                Some((best, second)) if t.popularity > best.popularity => {
                    (t, second.max(best.popularity))
                }
                Some((best, second)) => (best, second.max(t.popularity)),
            });
        }
    }
    let mut out: Vec<TitleMatch> = wanted
        .into_iter()
        .map(|(title_key, found)| {
            let found = found
                .filter(|(best, second)| best.popularity >= second * CLEAR_LEAD)
                .filter(|_| !GENERIC.contains(&title_key.as_str()))
                .map(|(best, _)| best);
            TitleMatch {
                title_key,
                media_type: found.map(|t| {
                    if t.media_type == "movie" {
                        "movie"
                    } else {
                        "tv"
                    }
                }),
                tmdb_id: found.map(|t| t.tmdb_id),
                title: found.map(|t| t.title.as_ref().unwrap_or(&t.original_title).clone()),
                popularity: found.map(|t| t.popularity),
            }
        })
        .collect();
    out.sort_by(|a, b| a.title_key.cmp(&b.title_key));
    out
}

/// The picture's own colour: every pixel weighted by how colourful it is, so a face against
/// a black studio still reads as skin and not as grey.
pub fn measure(bytes: &[u8]) -> Option<Tint> {
    let picture = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .ok()?
        .decode()
        .ok()?
        .thumbnail_exact(40, 40)
        .to_rgb8();
    let (mut sum, mut total) = ([0f32; 3], 0f32);
    for p in picture.pixels() {
        let [r, g, b] = p.0.map(|c| f32::from(c) / 255.0);
        let weight = 0.05 + r.max(g).max(b) - r.min(g).min(b);
        for (s, c) in sum.iter_mut().zip([r, g, b]) {
            *s += c * weight;
        }
        total += weight;
    }
    let [r, g, b] = sum.map(|s| s / total);
    let (max, min) = (r.max(g).max(b), r.min(g).min(b));
    let spread = max - min;
    let light = (max + min) / 2.0;
    if spread < 0.004 {
        return Some(Tint {
            hue: 35,
            saturation: 0,
        });
    }
    let hue = 60.0
        * if max == r {
            ((g - b) / spread).rem_euclid(6.0)
        } else if max == g {
            (b - r) / spread + 2.0
        } else {
            (r - g) / spread + 4.0
        };
    let saturation = spread / (1.0 - (2.0 * light - 1.0).abs()).max(0.01);
    Some(Tint {
        hue: (hue.round() as i16).rem_euclid(360),
        saturation: (saturation * 100.0).round().clamp(0.0, 100.0) as i16,
    })
}

/// A 1280 px backdrop is more than any guide shows, and hundreds are on screen in a day.
fn guide_size(url: &str) -> String {
    url.replace("/t/p/w1280/", "/t/p/w780/")
}

fn tiny(url: &str) -> String {
    url.replace("/t/p/w780/", "/t/p/w300/")
}

/// Fetches art for up to `limit` matched titles. Returns how many were asked about.
pub async fn fetch_art(
    pool: &PgPool,
    tmdb: &TmdbProvider,
    limit: i64,
    cancel: &CancellationToken,
) -> DbResult<usize> {
    let titles = repo::titles_wanting_art(pool, limit).await?;
    let asked = futures::stream::iter(titles)
        .take_until(cancel.cancelled())
        .map(|(title_key, media_type, id)| async move {
            let id = id.to_string();
            let found = match media_type.as_str() {
                "movie" => tmdb
                    .get_movie(&id)
                    .await
                    .map(|m| (m.backdrop_url, m.poster_url, m.genres)),
                _ => tmdb
                    .get_tv_show(&id)
                    .await
                    .map(|s| (s.backdrop_url, s.poster_url, s.genres)),
            };
            match found {
                Ok((image, poster, genres)) => {
                    let image = image.as_deref().map(guide_size);
                    repo::save_art(
                        pool,
                        &title_key,
                        image.as_deref(),
                        poster.as_deref(),
                        &genres,
                    )
                    .await
                    .map(|()| 1)
                }
                Err(e) => {
                    debug!(title_key, error = %e, "no TMDB art this time");
                    Ok(0)
                }
            }
        })
        .buffer_unordered(AT_ONCE)
        .collect::<Vec<DbResult<usize>>>()
        .await;
    asked.into_iter().sum()
}

/// Measures up to `limit` pictures. Returns how many could be read.
pub async fn measure_art(
    pool: &PgPool,
    http: &reqwest::Client,
    limit: i64,
    cancel: &CancellationToken,
) -> DbResult<usize> {
    let urls = repo::urls_wanting_tint(pool, limit).await?;
    let measured = futures::stream::iter(urls)
        .take_until(cancel.cancelled())
        .map(|url| async move {
            let bytes = async {
                let response = http.get(tiny(&url)).send().await.ok()?;
                response.error_for_status().ok()?.bytes().await.ok()
            }
            .await;
            let tint = match bytes {
                Some(bytes) => tokio::task::spawn_blocking(move || measure(&bytes))
                    .await
                    .ok()
                    .flatten(),
                None => None,
            };
            repo::save_tint(pool, &url, tint).await?;
            Ok(usize::from(tint.is_some()))
        })
        .buffer_unordered(AT_ONCE)
        .collect::<Vec<DbResult<usize>>>()
        .await;
    measured.into_iter().sum()
}

#[derive(Debug, Clone, Copy, Serialize)]
pub struct TintResponse {
    pub h: i16,
    pub s: i16,
}

#[derive(Debug, Clone, Serialize)]
pub struct TmdbRef {
    pub media_type: String,
    pub id: i32,
}

#[derive(Debug, Clone, Default)]
pub struct Art {
    /// The show's name as TMDB writes it.
    pub title: Option<String>,
    pub image_url: Option<String>,
    pub poster_url: Option<String>,
    pub tint: Option<TintResponse>,
    pub tmdb: Option<TmdbRef>,
    pub genres: Vec<String>,
    pub popularity: f32,
}

/// The titles and pictures to look up for a set of programmes.
#[derive(Debug, Default)]
pub struct Wanted {
    keys: HashSet<String>,
    urls: HashSet<String>,
}

/// Each programme is a title with the art its feed gave, if any.
impl<'a> FromIterator<(&'a str, Option<&'a str>)> for Wanted {
    fn from_iter<I: IntoIterator<Item = (&'a str, Option<&'a str>)>>(programmes: I) -> Self {
        let mut wanted = Self::default();
        for (title, image) in programmes {
            wanted.keys.insert(key(title));
            wanted.urls.extend(image.map(str::to_string));
        }
        wanted
    }
}

/// What is stored for a set of programmes, read once per request.
#[derive(Debug, Default)]
pub struct ArtIndex {
    titles: HashMap<String, TitleArt>,
    tints: HashMap<String, Tint>,
}

impl ArtIndex {
    pub async fn load(pool: &PgPool, wanted: Wanted) -> DbResult<Self> {
        let Wanted { keys, mut urls } = wanted;
        let keys: Vec<String> = keys.into_iter().collect();
        let titles: HashMap<String, TitleArt> = repo::by_keys(pool, &keys)
            .await?
            .into_iter()
            .map(|t| (t.title_key.clone(), t))
            .collect();
        urls.extend(titles.values().filter_map(|t| t.image_url.clone()));
        let urls: Vec<String> = urls.into_iter().collect();
        let tints = repo::tints(pool, &urls).await?.into_iter().collect();
        Ok(Self { titles, tints })
    }

    pub fn of(&self, title: &str, feed_image: Option<&str>) -> Art {
        let found = self.titles.get(&key(title));
        let image = feed_image.or_else(|| found.and_then(|t| t.image_url.as_deref()));
        Art {
            title: found.and_then(|t| t.title.clone()),
            image_url: image.map(art_url),
            poster_url: found.and_then(|t| t.poster_url.as_deref()).map(art_url),
            tint: image
                .and_then(|url| self.tints.get(url))
                .map(|t| TintResponse {
                    h: t.hue,
                    s: t.saturation,
                }),
            tmdb: found.and_then(|t| {
                Some(TmdbRef {
                    media_type: t.media_type.clone()?,
                    id: t.tmdb_id?,
                })
            }),
            genres: found.map(|t| t.genres.clone()).unwrap_or_default(),
            popularity: found.and_then(|t| t.popularity).unwrap_or_default(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn known(media: &str, id: i32, title: &str, popularity: f32) -> KnownTitle {
        KnownTitle {
            media_type: media.into(),
            tmdb_id: id,
            original_title: title.into(),
            title: None,
            popularity,
        }
    }

    #[test]
    fn only_a_clear_match_counts() {
        let known = [
            known("tv", 4614, "NCIS", 230.0),
            known("tv", 549, "Law & Order", 246.0),
            known("tv", 1, "Parenthood", 20.0),
            known("movie", 2, "Parenthood", 15.0),
            known("movie", 3, "News", 90.0),
            known("tv", 1668, "Friends", 115.0),
            known("movie", 4, "Friends", 3.0),
            KnownTitle {
                title: Some("Running Man".into()),
                ..known("tv", 33238, "런닝맨", 652.0)
            },
        ];
        let titles = [
            "NCIS",
            "LAW AND ORDER",
            "Parenthood",
            "News",
            "Friends",
            "Running Man",
            "Home Shopping",
            "...",
        ]
        .map(String::from);
        let got: HashMap<String, Option<i32>> = match_titles(&titles, &known)
            .into_iter()
            .map(|m| (m.title_key, m.tmdb_id))
            .collect();
        let want = [
            ("ncis", Some(4614)),
            ("lawandorder", Some(549)),
            ("parenthood", None),
            ("news", None),
            ("friends", Some(1668)),
            ("runningman", Some(33238)),
            ("homeshopping", None),
        ];
        assert_eq!(got, want.map(|(k, v)| (k.to_string(), v)).into());
    }

    fn png(paint: impl Fn(u32, u32) -> [u8; 3]) -> Vec<u8> {
        let mut out = Cursor::new(Vec::new());
        image::RgbImage::from_fn(80, 45, |x, y| image::Rgb(paint(x, y)))
            .write_to(&mut out, image::ImageFormat::Png)
            .unwrap();
        out.into_inner()
    }

    #[test]
    fn the_colour_is_the_colourful_part() {
        let blue_on_black =
            measure(&png(|x, _| if x < 20 { [20, 60, 220] } else { [8, 8, 8] })).unwrap();
        assert!(
            (215..=235).contains(&blue_on_black.hue),
            "{blue_on_black:?}"
        );
        assert!(blue_on_black.saturation > 60, "{blue_on_black:?}");

        let grey = measure(&png(|_, _| [120, 120, 120])).unwrap();
        assert_eq!(grey.saturation, 0);

        assert_eq!(measure(b"<html>404</html>"), None);
    }
}
