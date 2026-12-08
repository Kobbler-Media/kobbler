//! Blu-ray playlist (`BDMV/PLAYLIST/*.mpls`): the clips a title plays, its
//! streams by PID with their languages, and its chapter marks. ffmpeg's
//! `bluray:` input reports neither languages nor chapters.

const TICKS: f64 = 45_000.0;

#[derive(Debug, thiserror::Error)]
#[error("malformed playlist: {0}")]
pub struct MplsError(&'static str);

#[derive(Debug, Clone, PartialEq)]
pub struct Playlist {
    pub items: Vec<PlayItem>,
    /// The first item's streams; a title keeps one stream table throughout.
    pub streams: Vec<Stream>,
    /// Seconds from the start of the playlist.
    pub chapters: Vec<f64>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct PlayItem {
    pub clip: String,
    pub in_ticks: u32,
    pub out_ticks: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StreamKind {
    Video,
    Audio,
    Subtitle,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Stream {
    pub kind: StreamKind,
    pub pid: u16,
    pub coding_type: u8,
    pub language: Option<String>,
}

impl Playlist {
    pub fn duration_secs(&self) -> f64 {
        self.items
            .iter()
            .map(|i| f64::from(i.out_ticks.saturating_sub(i.in_ticks)) / TICKS)
            .sum()
    }

    pub fn clips(&self) -> impl Iterator<Item = &str> {
        self.items.iter().map(|i| i.clip.as_str())
    }
}

struct Reader<'a> {
    b: &'a [u8],
}

impl Reader<'_> {
    fn slice(&self, at: usize, len: usize) -> Result<&[u8], MplsError> {
        self.b.get(at..at + len).ok_or(MplsError("truncated"))
    }
    fn u8(&self, at: usize) -> Result<u8, MplsError> {
        self.b.get(at).copied().ok_or(MplsError("truncated"))
    }
    fn u16(&self, at: usize) -> Result<u16, MplsError> {
        let s = self.slice(at, 2)?;
        Ok(u16::from_be_bytes([s[0], s[1]]))
    }
    fn u32(&self, at: usize) -> Result<u32, MplsError> {
        let s = self.slice(at, 4)?;
        Ok(u32::from_be_bytes([s[0], s[1], s[2], s[3]]))
    }
}

pub fn parse(data: &[u8]) -> Result<Playlist, MplsError> {
    let r = Reader { b: data };
    if !r.slice(0, 4)?.eq(b"MPLS") {
        return Err(MplsError("no MPLS signature"));
    }
    let playlist_at = r.u32(8)? as usize;
    let marks_at = r.u32(12)? as usize;

    let item_count = r.u16(playlist_at + 6)?;
    let mut at = playlist_at + 10;
    let mut items = Vec::new();
    let mut streams = Vec::new();
    for index in 0..item_count {
        let len = r.u16(at)? as usize;
        let item = Reader {
            b: r.slice(at + 2, len)?,
        };
        let clip = String::from_utf8_lossy(item.slice(0, 5)?).into_owned();
        let multi_angle = item.u8(10)? & 0x10 != 0;
        let (in_ticks, out_ticks) = (item.u32(12)?, item.u32(16)?);
        if index == 0 {
            // UO mask (8), random-access flag, still mode and still time follow the times.
            let mut stn = 20 + 8 + 1 + 1 + 2;
            if multi_angle {
                let angles = item.u8(stn)? as usize;
                stn += 2 + angles.saturating_sub(1) * 10;
            }
            streams = stream_table(&item, stn)?;
        }
        items.push(PlayItem {
            clip,
            in_ticks,
            out_ticks,
        });
        at += 2 + len;
    }

    let mut chapters = Vec::new();
    let mark_count = r.u16(marks_at + 4)?;
    let starts: Vec<f64> = items
        .iter()
        .scan(0.0, |offset, i| {
            let start = *offset;
            *offset += f64::from(i.out_ticks.saturating_sub(i.in_ticks)) / TICKS;
            Some(start)
        })
        .collect();
    for m in 0..usize::from(mark_count) {
        let mark = marks_at + 6 + m * 14;
        if r.u8(mark + 1)? != 1 {
            continue;
        }
        let item = usize::from(r.u16(mark + 2)?);
        let ts = r.u32(mark + 4)?;
        let (Some(play), Some(start)) = (items.get(item), starts.get(item)) else {
            continue;
        };
        chapters.push(start + f64::from(ts.saturating_sub(play.in_ticks)) / TICKS);
    }
    Ok(Playlist {
        items,
        streams,
        chapters,
    })
}

fn stream_table(item: &Reader<'_>, at: usize) -> Result<Vec<Stream>, MplsError> {
    let counts = [
        (StreamKind::Video, item.u8(at + 4)?),
        (StreamKind::Audio, item.u8(at + 5)?),
        (StreamKind::Subtitle, item.u8(at + 6)?),
    ];
    let mut pos = at + 16;
    let mut streams = Vec::new();
    for (kind, count) in counts {
        for _ in 0..count {
            let entry_len = item.u8(pos)? as usize;
            let entry = Reader {
                b: item.slice(pos + 1, entry_len)?,
            };
            let pid = match entry.u8(0)? {
                1 => entry.u16(1)?,
                2 | 4 => entry.u16(3)?,
                3 => entry.u16(2)?,
                _ => return Err(MplsError("unknown stream entry type")),
            };
            pos += 1 + entry_len;
            let attr_len = item.u8(pos)? as usize;
            let attrs = Reader {
                b: item.slice(pos + 1, attr_len)?,
            };
            pos += 1 + attr_len;
            let coding_type = attrs.u8(0)?;
            let lang_at = match kind {
                StreamKind::Video => None,
                StreamKind::Audio => Some(2),
                // Text subtitles (0x92) carry a character code before the language.
                StreamKind::Subtitle => Some(if coding_type == 0x92 { 2 } else { 1 }),
            };
            let language = lang_at
                .and_then(|l| attrs.slice(l, 3).ok())
                .map(|l| String::from_utf8_lossy(l).trim().to_ascii_lowercase())
                .filter(|l| l.len() == 3 && l.chars().all(|c| c.is_ascii_alphabetic()));
            streams.push(Stream {
                kind,
                pid,
                coding_type,
                language,
            });
        }
    }
    Ok(streams)
}
