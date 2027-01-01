//! Where a file's picture actually sits inside its frame: black bars baked into the encode
//! (a scope film inside 1920x1080, 4:3 inside 16:9) read from the trickplay thumbnails the
//! analyze pipeline already wrote, so nothing is decoded for it.

use super::keyframes::KeyframeReader;
use image::GrayImage;
use kobbler_db::media_types::{MediaType, PictureArea};
use kobbler_db::repositories::file_pictures::PictureCheckFile;
use kobbler_db::repositories::{episode_skip_segments, file_pictures, movie_skip_segments};
use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;
use tokio::sync::mpsc;
use uuid::Uuid;

/// Brighter than this is picture. A baked-in bar is true black — its thumbnails measure 0–2
/// — while a dark set, a stage or a night sky sits around 7–11, and must not read as bars.
const LIT_LUMA: u8 = 6;
/// A row or column is picture once this much of it is lit, so a channel logo or a
/// subtitle sitting in a bar does not count as picture.
const LIT_SHARE: f64 = 0.2;
/// A frame this dark overall cannot tell a bar from a night scene.
const DARK_MEAN_LUMA: f64 = 20.0;
/// Each edge takes the bar that at least nine in ten frames have: a film that opens up to
/// a taller ratio for some scenes reads as having no bar there, rather than being cut.
const BAR_PERCENTILE: f64 = 0.1;
/// Thinner than this is the edge of the encode, not a bar.
const MIN_BAR: f64 = 0.02;
const MIN_FRAMES: usize = 12;

const SAMPLES: usize = 24;
/// Clear of most cold opens, title cards and credits, which a sample cannot be told from.
const SAMPLED_SPAN: (f64, f64) = (0.08, 0.88);
const SAMPLE_WIDTH: i32 = 320;
const GRABS_AT_ONCE: usize = 3;
const GRAB_TIMEOUT: Duration = Duration::from_secs(20);
/// Bars of two frames within this of each other are the same bar.
const SAME_BAR: f64 = 0.012;

type Insets = [f64; 4];

/// Every other one first, so the first half already spans the whole film.
fn sample_times(duration_secs: f64) -> Vec<f64> {
    let (from, to) = SAMPLED_SPAN;
    (0..SAMPLES)
        .step_by(2)
        .chain((1..SAMPLES).step_by(2))
        .map(|i| duration_secs * (from + (to - from) * i as f64 / (SAMPLES - 1) as f64))
        .collect()
}

/// Works through `times` with the others sharing `next`, until nobody listens.
fn read_samples(
    source: &str,
    times: &[f64],
    next: &AtomicUsize,
    found: &mpsc::UnboundedSender<Option<Insets>>,
) {
    let mut reader = None;
    while let Some(&at) = times.get(next.fetch_add(1, Ordering::Relaxed)) {
        if reader.is_none() {
            reader = KeyframeReader::open(source, SAMPLE_WIDTH, GRAB_TIMEOUT).ok();
        }
        let frame = reader.as_mut().map(|reader| reader.at(at));
        if !matches!(frame, Some(Ok(_))) {
            reader = None;
        }
        let insets = frame
            .and_then(|f| f.ok().flatten())
            .as_ref()
            .and_then(frame_insets);
        if found.send(insets).is_err() {
            return;
        }
    }
}

/// The same measurement for a file nothing has analysed, a debrid stream above all: a few
/// frames are read from across it, by seeking, at a path or a URL, and no more of them than
/// it takes to be sure. `None` when it cannot say.
pub async fn check_source(source: &str, duration_secs: f64) -> Option<PictureArea> {
    if duration_secs <= 0.0 {
        return None;
    }
    let times = Arc::new(sample_times(duration_secs));
    let next = Arc::new(AtomicUsize::new(0));
    let (found, mut samples) = mpsc::unbounded_channel();
    for _ in 0..GRABS_AT_ONCE {
        let (source, times, next, found) = (
            source.to_string(),
            times.clone(),
            next.clone(),
            found.clone(),
        );
        tokio::task::spawn_blocking(move || read_samples(&source, &times, &next, &found));
    }
    drop(found);

    let mut insets = Vec::new();
    while let Ok(Some(sample)) = tokio::time::timeout(GRAB_TIMEOUT, samples.recv()).await {
        insets.extend(sample);
        if let Some(area) = agreed(&insets) {
            return Some(area);
        }
    }
    usual(&insets)
}

/// `None` when too few frames could be read to say; [`PictureArea::FULL`] when there are no bars.
pub fn detect(frames: &[(f64, GrayImage)], exclude: &[(f64, f64)]) -> Option<PictureArea> {
    let insets: Vec<Insets> = frames
        .iter()
        .filter(|(at, _)| {
            !exclude
                .iter()
                .any(|(start, end)| (*start..*end).contains(at))
        })
        .filter_map(|(_, frame)| frame_insets(frame))
        .collect();
    usual(&insets)
}

fn usual(insets: &[Insets]) -> Option<PictureArea> {
    if insets.len() < MIN_FRAMES {
        return None;
    }
    let edge = |i: usize| {
        let mut values: Vec<f64> = insets.iter().map(|e| e[i]).collect();
        values.sort_by(f64::total_cmp);
        values[(values.len() as f64 * BAR_PERCENTILE) as usize]
    };
    Some(inside([edge(0), edge(1), edge(2), edge(3)]))
}

/// What the samples so far settle without waiting for the rest: bars no frame reaches into and
/// at least half show exactly. One taller frame, or mostly dark edges, and it takes them all.
fn agreed(insets: &[Insets]) -> Option<PictureArea> {
    if insets.len() < MIN_FRAMES {
        return None;
    }
    let least: Insets =
        std::array::from_fn(|i| insets.iter().map(|e| e[i]).fold(f64::INFINITY, f64::min));
    let settled = (0..4).all(|i| {
        let same = insets.iter().filter(|e| e[i] - least[i] <= SAME_BAR);
        same.count() * 2 >= insets.len()
    });
    settled.then(|| inside(least))
}

fn inside(bars: Insets) -> PictureArea {
    let [top, bottom, left, right] = bars.map(|bar| if bar < MIN_BAR { 0.0 } else { bar });
    PictureArea {
        x: left,
        y: top,
        width: 1.0 - left - right,
        height: 1.0 - top - bottom,
    }
}

/// Top, bottom, left and right bars of one frame as fractions of it.
fn frame_insets(frame: &GrayImage) -> Option<Insets> {
    let (w, h) = frame.dimensions();
    if w == 0 || h == 0 {
        return None;
    }
    let mean = frame.pixels().map(|p| f64::from(p.0[0])).sum::<f64>() / f64::from(w * h);
    if mean < DARK_MEAN_LUMA {
        return None;
    }
    let lit = |x: u32, y: u32| frame.get_pixel(x, y).0[0] > LIT_LUMA;
    let row_lit = |y: u32| {
        f64::from((0..w).filter(|&x| lit(x, y)).count() as u32) >= f64::from(w) * LIT_SHARE
    };
    let col_lit = |x: u32| {
        f64::from((0..h).filter(|&y| lit(x, y)).count() as u32) >= f64::from(h) * LIT_SHARE
    };
    let top = (0..h).find(|&y| row_lit(y))?;
    let bottom = (0..h).rev().find(|&y| row_lit(y))?;
    let left = (0..w).find(|&x| col_lit(x))?;
    let right = (0..w).rev().find(|&x| col_lit(x))?;
    Some([
        f64::from(top) / f64::from(h),
        f64::from(h - 1 - bottom) / f64::from(h),
        f64::from(left) / f64::from(w),
        f64::from(w - 1 - right) / f64::from(w),
    ])
}

/// Reads a file's trickplay, leaving out its intro and credits ranges when they are known —
/// those are often framed differently from what they wrap — and records what it finds.
pub async fn check_file(
    pool: &sqlx::PgPool,
    storage_root: &str,
    media_type: MediaType,
    file_id: Uuid,
) -> kobbler_db::repositories::Result<Option<PictureArea>> {
    let exclude: Vec<(f64, f64)> = match media_type {
        MediaType::Movie => movie_skip_segments::list_by_movie_file(pool, file_id)
            .await?
            .into_iter()
            .map(|s| (s.start_seconds, s.end_seconds))
            .collect(),
        MediaType::Episode => episode_skip_segments::list_by_episode_file(pool, file_id)
            .await?
            .into_iter()
            .map(|s| (s.start_seconds, s.end_seconds))
            .collect(),
        MediaType::Recording => return Ok(None),
    };
    let dir = super::trickplay_dir(storage_root, file_id);
    let area = tokio::task::spawn_blocking(move || {
        read_trickplay(&dir)
            .ok()
            .and_then(|frames| detect(&frames, &exclude))
    })
    .await
    .ok()
    .flatten();
    file_pictures::record(
        pool,
        &PictureCheckFile {
            media_type,
            file_id,
        },
        area,
    )
    .await?;
    Ok(area)
}

/// Every thumbnail in a trickplay directory with the time it shows, cut from the sprite
/// sheets `thumbnails.vtt` maps them into.
pub fn read_trickplay(dir: &Path) -> std::io::Result<Vec<(f64, GrayImage)>> {
    let vtt = std::fs::read_to_string(dir.join("thumbnails.vtt"))?;
    let mut sheets: std::collections::HashMap<String, GrayImage> = std::collections::HashMap::new();
    let mut frames = Vec::new();
    let mut start = None;
    for line in vtt.lines() {
        if let Some((from, _)) = line.split_once(" --> ") {
            start = parse_timestamp(from);
            continue;
        }
        let (Some(at), Some((sheet, xywh))) = (start.take(), line.split_once("#xywh=")) else {
            continue;
        };
        let [x, y, w, h] = match xywh
            .split(',')
            .map(str::parse::<u32>)
            .collect::<Result<Vec<_>, _>>()
        {
            Ok(v) if v.len() == 4 => [v[0], v[1], v[2], v[3]],
            _ => continue,
        };
        if !sheets.contains_key(sheet) {
            let Ok(img) = image::open(dir.join(sheet)) else {
                continue;
            };
            sheets.insert(sheet.to_string(), img.to_luma8());
        }
        let img = &sheets[sheet];
        if x + w <= img.width() && y + h <= img.height() {
            frames.push((at, image::imageops::crop_imm(img, x, y, w, h).to_image()));
        }
    }
    Ok(frames)
}

fn parse_timestamp(text: &str) -> Option<f64> {
    let mut secs = 0.0;
    for part in text.trim().split(':') {
        secs = secs * 60.0 + part.parse::<f64>().ok()?;
    }
    Some(secs)
}

#[cfg(test)]
mod tests {
    use super::*;

    const W: u32 = 320;
    const H: u32 = 180;

    /// A frame whose picture spans `rows` and `cols`, black elsewhere, with a bright
    /// logo optionally stamped into the bottom bar.
    fn frame(
        rows: std::ops::Range<u32>,
        cols: std::ops::Range<u32>,
        luma: u8,
        logo_in_bar: bool,
    ) -> GrayImage {
        GrayImage::from_fn(W, H, |x, y| {
            let logo = logo_in_bar && (H - 14..H - 4).contains(&y) && (W - 50..W - 10).contains(&x);
            let picture = rows.contains(&y) && cols.contains(&x);
            image::Luma([if logo {
                235
            } else if picture {
                luma.saturating_add(((x + y) % 40) as u8)
            } else {
                3
            }])
        })
    }

    fn timed(frames: Vec<GrayImage>) -> Vec<(f64, GrayImage)> {
        frames
            .into_iter()
            .enumerate()
            .map(|(i, f)| (i as f64 * 5.0, f))
            .collect()
    }

    fn close(a: f64, b: f64) -> bool {
        (a - b).abs() < 0.01
    }

    #[test]
    fn a_letterbox_is_found_even_with_a_logo_in_the_bar() {
        let frames = timed(
            (0..40)
                .map(|i| frame(23..157, 0..W, 90, i % 2 == 0))
                .collect(),
        );
        let area = detect(&frames, &[]).unwrap();
        assert!(
            close(area.y, 23.0 / H as f64) && close(area.height, 134.0 / H as f64),
            "{area:?}"
        );
        assert!(close(area.x, 0.0) && close(area.width, 1.0), "{area:?}");
    }

    #[test]
    fn a_pillarbox_is_found() {
        let frames = timed((0..40).map(|_| frame(0..H, 40..280, 90, false)).collect());
        let area = detect(&frames, &[]).unwrap();
        assert!(
            close(area.x, 40.0 / W as f64) && close(area.width, 240.0 / W as f64),
            "{area:?}"
        );
    }

    #[test]
    fn a_full_frame_has_no_bars_and_dark_scenes_do_not_invent_them() {
        let mut frames: Vec<_> = (0..30).map(|_| frame(0..H, 0..W, 90, false)).collect();
        frames.extend((0..30).map(|_| frame(40..140, 0..W, 2, false)));
        let area = detect(&timed(frames), &[]).unwrap();
        assert_eq!(area, PictureArea::FULL);
    }

    #[test]
    fn bars_that_come_and_go_are_not_cropped_away() {
        let frames = timed(
            (0..40)
                .map(|i| {
                    if i % 3 == 0 {
                        frame(0..H, 0..W, 90, false)
                    } else {
                        frame(23..157, 0..W, 90, false)
                    }
                })
                .collect(),
        );
        assert_eq!(detect(&frames, &[]).unwrap(), PictureArea::FULL);
    }

    #[test]
    fn intros_and_credits_are_left_out() {
        let mut frames: Vec<_> = (0..12).map(|_| frame(0..H, 0..W, 90, false)).collect();
        frames.extend((0..40).map(|_| frame(23..157, 0..W, 90, false)));
        let area = detect(&timed(frames), &[(0.0, 58.0)]).unwrap();
        assert!(close(area.y, 23.0 / H as f64), "{area:?}");
    }

    /// A comedian lit centre stage in a dark room: the room is dim, not black.
    #[test]
    fn a_dark_set_around_the_subject_is_not_a_bar() {
        let stage = |_| {
            GrayImage::from_fn(W, H, |x, y| {
                let lit = (60..260).contains(&x) && (35..150).contains(&y);
                image::Luma([if lit {
                    140
                } else {
                    8 + ((x * 7 + y * 3) % 6) as u8
                }])
            })
        };
        assert_eq!(
            detect(&timed((0..30).map(stage).collect()), &[]).unwrap(),
            PictureArea::FULL
        );
    }

    /// Serves the letterboxed fixture and counts how often it is read from its first byte.
    async fn served() -> (String, std::sync::Arc<std::sync::atomic::AtomicUsize>) {
        use axum::http::{HeaderMap, StatusCode, header};
        use axum::response::IntoResponse;
        use std::sync::atomic::{AtomicUsize, Ordering};

        const FILM: &[u8] =
            include_bytes!("../../../../api/tests/fixtures/picture/letterboxed.mkv");
        let opens = std::sync::Arc::new(AtomicUsize::new(0));
        let counted = opens.clone();
        let film = move |headers: HeaderMap| {
            let counted = counted.clone();
            async move {
                let from = headers
                    .get(header::RANGE)
                    .and_then(|r| r.to_str().ok()?.strip_prefix("bytes=")?.split('-').next())
                    .and_then(|from| from.parse::<usize>().ok())
                    .unwrap_or(0);
                if from == 0 {
                    counted.fetch_add(1, Ordering::Relaxed);
                }
                let range = format!("bytes {from}-{}/{}", FILM.len() - 1, FILM.len());
                let headers = [
                    (header::CONTENT_RANGE, range),
                    (header::ACCEPT_RANGES, "bytes".to_string()),
                ];
                (StatusCode::PARTIAL_CONTENT, headers, &FILM[from..]).into_response()
            }
        };
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/film.mkv", listener.local_addr().unwrap());
        let app = axum::Router::new().route("/film.mkv", axum::routing::get(film));
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        (url, opens)
    }

    #[tokio::test]
    async fn a_stream_is_opened_once_a_reader_not_once_a_frame() {
        let (url, opens) = served().await;
        let area = check_source(&url, 40.0).await.unwrap();
        assert!(
            close(area.y, 52.0 / 240.0) && close(area.height, 136.0 / 240.0),
            "{area:?}"
        );
        let opens = opens.load(std::sync::atomic::Ordering::Relaxed);
        assert!(opens <= GRABS_AT_ONCE, "opened {opens} times");
    }

    #[test]
    fn half_the_samples_settle_it_only_when_they_agree() {
        let bars = [0.1, 0.1, 0.0, 0.0];
        let tall = [0.0; 4];
        let dark_floor = [0.1, 0.4, 0.0, 0.0];
        let barred = |n: usize, rest: Insets| [vec![bars; n], vec![rest; 12 - n]].concat();

        let area = agreed(&barred(12, bars)).unwrap();
        assert!(close(area.y, 0.1) && close(area.height, 0.8), "{area:?}");
        assert_eq!(agreed(&barred(8, dark_floor)), Some(area));
        assert_eq!(agreed(&barred(5, dark_floor)), None, "mostly dark edges");
        assert_eq!(agreed(&barred(11, tall)), None, "one frame opens up");
        assert_eq!(agreed(&barred(4, tall)), Some(PictureArea::FULL));
        assert_eq!(agreed(&vec![bars; 11]), None, "too few");
    }

    #[test]
    fn too_few_readable_frames_say_nothing() {
        assert_eq!(
            detect(
                &timed((0..5).map(|_| frame(23..157, 0..W, 90, false)).collect()),
                &[]
            ),
            None
        );
    }
}
