//! Which playlists on a disc are worth listing, and what each one is: the main
//! feature, or an extra. TheDiscDB says when it knows the disc; otherwise the
//! longest distinct title is the film and the rest of any length are extras.

use super::mpls::Playlist;

/// Warnings, logos and menu loops sit under this; real extras rarely do.
const MIN_EXTRA_SECS: f64 = 60.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TitleKind {
    Main,
    Extra,
    DeletedScene,
    Trailer,
}

impl TitleKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Main => "main",
            Self::Extra => "extra",
            Self::DeletedScene => "deleted_scene",
            Self::Trailer => "trailer",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        [Self::Main, Self::Extra, Self::DeletedScene, Self::Trailer]
            .into_iter()
            .find(|k| k.as_str() == s)
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Title {
    pub playlist: u32,
    pub kind: TitleKind,
    pub name: Option<String>,
    pub duration_secs: f64,
}

/// A title as TheDiscDB lists it: by playlist, or by the clips it plays.
#[derive(Debug, Clone, PartialEq)]
pub struct KnownTitle {
    pub source: KnownSource,
    pub kind: TitleKind,
    pub name: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum KnownSource {
    Playlist(u32),
    Clips(Vec<String>),
}

pub fn titles(playlists: &[(u32, Playlist)], known: &[KnownTitle]) -> Vec<Title> {
    let distinct = distinct(playlists);
    let mut out: Vec<Title> = known
        .iter()
        .filter_map(|k| {
            let (number, playlist) = distinct.iter().find(|(n, p)| match &k.source {
                KnownSource::Playlist(want) => n == want,
                KnownSource::Clips(clips) => p.clips().eq(clips.iter().map(String::as_str)),
            })?;
            Some(Title {
                playlist: *number,
                kind: k.kind,
                name: k.name.clone(),
                duration_secs: playlist.duration_secs(),
            })
        })
        .collect();
    out.dedup_by_key(|t| t.playlist);
    if out.iter().any(|t| t.kind == TitleKind::Main) {
        return out;
    }

    let main = distinct.iter().max_by(|a, b| {
        a.1.duration_secs()
            .total_cmp(&b.1.duration_secs())
            .then(b.0.cmp(&a.0))
    });
    let Some((main, _)) = main else {
        return out;
    };
    let mut guessed: Vec<Title> = distinct
        .iter()
        .filter(|(n, p)| n == main || p.duration_secs() >= MIN_EXTRA_SECS)
        .map(|(n, p)| Title {
            playlist: *n,
            kind: if n == main {
                TitleKind::Main
            } else {
                TitleKind::Extra
            },
            name: None,
            duration_secs: p.duration_secs(),
        })
        .collect();
    for t in &mut guessed {
        if let Some(named) = out.iter().find(|k| k.playlist == t.playlist) {
            t.kind = if t.kind == TitleKind::Main {
                TitleKind::Main
            } else {
                named.kind
            };
            t.name.clone_from(&named.name);
        }
    }
    guessed
}

/// Drops menu loops (a clip played over and over) and playlists that only
/// repeat another's clips, keeping the lowest-numbered of each.
fn distinct(playlists: &[(u32, Playlist)]) -> Vec<(u32, &Playlist)> {
    let mut seen: Vec<Vec<&str>> = Vec::new();
    let mut out = Vec::new();
    let mut sorted: Vec<&(u32, Playlist)> = playlists.iter().collect();
    sorted.sort_by_key(|(n, _)| *n);
    for (number, playlist) in sorted {
        let clips: Vec<&str> = playlist.clips().collect();
        let loops = clips
            .iter()
            .any(|c| clips.iter().filter(|o| *o == c).count() > 2);
        if clips.is_empty() || loops || seen.contains(&clips) {
            continue;
        }
        seen.push(clips);
        out.push((*number, playlist));
    }
    out
}

/// Chapter starts worth showing: the marks a playlist ends on, or repeats, are not chapters.
pub fn chapters(playlist: &Playlist) -> Vec<f64> {
    let end = playlist.duration_secs();
    let mut out: Vec<f64> = Vec::new();
    for &start in &playlist.chapters {
        if start < end - 1.0 && out.last().is_none_or(|last| start - last >= 1.0) {
            out.push(start);
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bluray::mpls::PlayItem;

    fn playlist(clips: &[&str], secs: u32) -> Playlist {
        let per = secs * 45_000 / clips.len() as u32;
        Playlist {
            items: clips
                .iter()
                .map(|c| PlayItem {
                    clip: (*c).to_string(),
                    in_ticks: 0,
                    out_ticks: per,
                })
                .collect(),
            streams: Vec::new(),
            chapters: Vec::new(),
        }
    }

    fn disc() -> Vec<(u32, Playlist)> {
        vec![
            (20, playlist(&["00021", "00022"], 40)),
            (250, playlist(&["00250"], 213)),
            (251, playlist(&["01064"], 393)),
            (800, playlist(&["00800"], 5311)),
            (801, playlist(&["00800"], 5311)),
            (1000, playlist(&["01010"; 300], 13559)),
        ]
    }

    #[test]
    fn without_disc_data_the_longest_distinct_title_is_the_film() {
        let titles = titles(&disc(), &[]);
        let summary: Vec<_> = titles.iter().map(|t| (t.playlist, t.kind)).collect();
        assert_eq!(
            summary,
            vec![
                (250, TitleKind::Extra),
                (251, TitleKind::Extra),
                (800, TitleKind::Main)
            ]
        );
    }

    #[test]
    fn disc_data_names_titles_by_playlist_or_by_clip() {
        let known = [
            KnownTitle {
                source: KnownSource::Playlist(800),
                kind: TitleKind::Main,
                name: Some("The Film".into()),
            },
            KnownTitle {
                source: KnownSource::Clips(vec!["01064".into()]),
                kind: TitleKind::DeletedScene,
                name: Some("Cut".into()),
            },
        ];
        let titles = titles(&disc(), &known);
        let summary: Vec<_> = titles
            .iter()
            .map(|t| (t.playlist, t.kind, t.name.as_deref()))
            .collect();
        assert_eq!(
            summary,
            vec![
                (800, TitleKind::Main, Some("The Film")),
                (251, TitleKind::DeletedScene, Some("Cut"))
            ]
        );
    }

    #[test]
    fn disc_data_without_a_main_feature_still_names_the_guessed_extras() {
        let known = [KnownTitle {
            source: KnownSource::Clips(vec!["00250".into()]),
            kind: TitleKind::Extra,
            name: Some("Featurette".into()),
        }];
        let titles = titles(&disc(), &known);
        let named: Vec<_> = titles
            .iter()
            .filter_map(|t| t.name.as_deref().map(|n| (t.playlist, n)))
            .collect();
        assert_eq!(named, vec![(250, "Featurette")]);
        assert!(
            titles
                .iter()
                .any(|t| t.playlist == 800 && t.kind == TitleKind::Main)
        );
    }

    #[test]
    fn a_closing_mark_is_not_a_chapter() {
        let mut p = playlist(&["00800"], 100);
        p.chapters = vec![0.0, 30.0, 30.2, 99.9];
        assert_eq!(chapters(&p), vec![0.0, 30.0]);
    }
}
