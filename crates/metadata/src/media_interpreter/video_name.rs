//! What a video's file name and folders say it is.
//!
//! The name is read first and the nearest folder that could be a title second, so a file
//! dropped in "Downloads" is never taken for a show called Downloads. The To sort page reads
//! names by the same rules (web-v2 settings/roots/sort/guess.ts).

use regex::Regex;
use std::sync::LazyLock;

macro_rules! re {
    ($name:ident, $pattern:expr) => {
        static $name: LazyLock<Regex> = LazyLock::new(|| Regex::new($pattern).unwrap());
    };
}

re!(
    GENERIC_FOLDER,
    r"(?i)^(?:downloads?|incoming|incomplete|completed?|torrents?|usenet|nzb|tv|tv ?shows?|shows?|series|movies?|films?|videos?|media|misc|unsorted|to ?sort|sort|new|old|other|stuff|dump|backups?(?: \d+)?|archive|temp|tmp|new folder(?: \(?\d+\)?)?|home movies|camera roll|dcim|data|library|kids|disc ?\d+|cd ?\d+|dvd ?\d*|video_ts|bdmv|stream|[a-z0-9])$"
);
re!(
    SEASON_FOLDER,
    r"(?i)(?:^|[\s._-])(?:season|series|s)[ ._-]*(\d{1,2})$"
);
re!(
    SEASON_ONLY_FOLDER,
    r"(?i)^(?:season|series|s)[ ._-]*\d{1,2}$"
);
re!(
    SEASON_SUFFIX,
    r"(?i)[\s-]+(?:season|series|s) ?\d{1,2}\b.*$"
);
re!(SPECIALS_FOLDER, r"(?i)^(?:specials?|extras?)$");
re!(
    CAMERA,
    r"(?i)^(?:vid|img|dsc[nf]?|mvi|mov|pxl|gopr|gh\d\d|gx\d\d|p\d{2}|wp|screen ?recording|whatsapp video)[ _-]?\d{3,}"
);
re!(
    DATE_NAME,
    r"^(?:19|20)\d{2}[-_. ]?(?:0[1-9]|1[0-2])[-_. ]?(?:0[1-9]|[12]\d|3[01])(?:[-_ T.]\d{2}[-_.]?\d{2}[-_.]?\d{2})?\b"
);
re!(
    NOTHING_NAME,
    r"(?i)^(?:new recording|recording|untitled|video|movie|film|sample|asdf+|qwerty|final|test|output|export)\b"
);
re!(
    JUNK,
    r"(?i)\b(?:2160p|1080[pi]|720p|576p|480p|4k|uhd|hdr10?|dv|blu-?ray|bdrip|brrip|web-?dl|web-?rip|hdtv|pdtv|dvd-?rip|dvdscr|dvd[59]?|xvid|divx|x26[45]|h ?26[45]|hevc|avc|av1|aac|ac3|dts|remux|10bit)\b"
);
// Words of a release name that are also words of a title ("A Complete Unknown"), so they only
// count at its end.
re!(
    JUNK_TAIL,
    r"(?i)[\s-]+(?:proper|repack|extended|unrated|remastered|internal|multi|complete|web)$"
);
re!(S_E, r"(?i)(?:^|[^a-z0-9])s(\d{1,2})[ ._-]*e(\d{1,4})");
re!(S_E_MORE, r"(?i)^[ ._-]*(?:e|-e?)(\d{1,4})");
re!(
    SEASON_EPISODE,
    r"(?i)(?:^|[^a-z0-9])(?:season|series)[ ._-]*(\d{1,2})[ ._,-]*(?:episode|ep)[ ._-]*(\d{1,3})"
);
re!(N_X_N, r"(?i)(?:^|[^a-z0-9])(\d{1,2})x(\d{2,3})");
re!(N_X_N_MORE, r"(?i)^-(?:\d{1,2}x)?(\d{2,3})");
re!(
    EPISODE_ONLY,
    r"(?i)(?:^|[^a-z0-9])(?:episode|epi|ep|e)[ ._-]*(\d{1,3})"
);
// "Show - 07": how anime is numbered.
re!(DASH_NUMBER, r"(?i)[a-z0-9)!?] - (\d{1,3})(?:$|[ (\[])");
// "peep show 501": only after a title.
re!(THREE_DIGITS, r"(?i)[a-z][ ._-]+([1-9])(\d{2})(?:$|[ ._-])");
re!(YEAR, r"(?:^|[\s(\[])((?:19|20)\d{2})");
re!(GROUP_TAG, r"^\[[^\]]*\]\s*");
re!(COPY_OF, r"(?i)^copy of\s*");
re!(EXTENSION, r"(?i)\.[a-z0-9]{2,4}$");

#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct Title {
    pub name: String,
    pub year: Option<u32>,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct EpisodeName {
    pub show: Option<Title>,
    pub season: Option<u32>,
    pub episodes: Vec<u32>,
}

fn spaced(s: &str) -> String {
    s.split(|c: char| c == '.' || c == '_' || c.is_whitespace())
        .filter(|w| !w.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

fn trim_ends(s: &str) -> &str {
    s.trim_matches(|c: char| c.is_whitespace() || matches!(c, '-' | '–' | ',' | '(' | '['))
}

fn number(s: &str) -> u32 {
    s.parse().expect("at most four digits")
}

fn followed_by(s: &str, end: usize, test: impl Fn(char) -> bool) -> bool {
    s[end..].chars().next().is_some_and(test)
}

/// "0335b4001412" or "x7Gq2Lp9Zt4": a name nobody typed.
fn is_random(s: &str) -> bool {
    let hex: String = s.chars().filter(|c| !"{}()-".contains(*c)).collect();
    if hex.len() >= 8
        && hex.chars().all(|c| c.is_ascii_hexdigit())
        && hex.chars().any(|c| c.is_ascii_digit())
    {
        return true;
    }
    if s.len() < 10 || !s.chars().all(|c| c.is_ascii_alphanumeric()) {
        return false;
    }
    let switches = s
        .as_bytes()
        .windows(2)
        .filter(|w| w[0].is_ascii_digit() != w[1].is_ascii_digit())
        .count();
    switches >= 5
}

fn is_camera(base: &str) -> bool {
    CAMERA.is_match(base) || DATE_NAME.is_match(base)
}

/// "disc2_t00": words that count files and name nothing.
fn only_counts(base: &str) -> bool {
    const COUNTERS: &[&str] = &[
        "disc", "disk", "title", "track", "t", "cd", "dvd", "vts", "video", "file", "part", "copy",
        "of", "ep", "episode", "e", "s", "season",
    ];
    base.to_lowercase()
        .split(|c: char| c.is_whitespace() || c.is_ascii_digit() || "._()-".contains(c))
        .filter(|w| !w.is_empty())
        .all(|w| COUNTERS.contains(&w))
}

/// "Alien (1979)" or "alien 1979 1080p": the title, and the year when one is given.
fn title_and_year(raw: &str) -> Option<Title> {
    let text = spaced(&GROUP_TAG.replace(raw, ""));
    // A title can be a year ("1917 2019"), so the last one after some text counts.
    let year = YEAR
        .captures_iter(&text)
        .filter_map(|c| {
            let (whole, year) = (c.get(0)?, c.get(1)?);
            let ends = !followed_by(&text, year.end(), |c| {
                !c.is_whitespace() && c != ')' && c != ']'
            });
            (ends && !trim_ends(&text[..whole.start()]).is_empty())
                .then(|| (whole.start(), number(year.as_str())))
        })
        .last();
    let mut name = &text[..year.map_or(text.len(), |(at, _)| at)];
    if let Some(junk) = JUNK.find(name) {
        name = &name[..junk.start()];
    }
    name = trim_ends(name);
    while let Some(tail) = JUNK_TAIL.find(name) {
        name = trim_ends(&name[..tail.start()]);
    }
    name.chars().any(char::is_alphanumeric).then(|| Title {
        name: capitalized(name),
        year: year.map(|(_, y)| y),
    })
}

/// Names typed all in lower case get capitals; any other case was someone's choice.
fn capitalized(name: &str) -> String {
    if name.chars().any(char::is_uppercase) {
        return name.to_string();
    }
    name.split(' ')
        .map(|word| {
            let mut chars = word.chars();
            match chars.next() {
                Some(first) => first.to_uppercase().chain(chars).collect(),
                None => String::new(),
            }
        })
        .collect::<Vec<String>>()
        .join(" ")
}

/// Whether two names differ only by case, punctuation or a leading article.
fn same_title(a: &str, b: &str) -> bool {
    let key = |s: &str| {
        let lower = s
            .to_lowercase()
            .replace(['\'', '’'], "")
            .replace('&', " and ");
        let words: Vec<&str> = lower
            .split(|c: char| !c.is_alphanumeric())
            .filter(|w| !w.is_empty())
            .collect();
        match words.as_slice() {
            ["the" | "a" | "an", rest @ ..] if !rest.is_empty() => rest.join(" "),
            all => all.join(" "),
        }
    };
    key(a) == key(b)
}

/// The nearest folder whose name could be a title.
fn folder_title(folders: &[&str]) -> Option<Title> {
    folders.iter().rev().find_map(|folder| {
        let name = spaced(folder);
        if SEASON_ONLY_FOLDER.is_match(&name)
            || SPECIALS_FOLDER.is_match(&name)
            || GENERIC_FOLDER.is_match(&name)
            || is_random(folder)
        {
            return None;
        }
        title_and_year(&SEASON_SUFFIX.replace(&name, ""))
    })
}

fn folder_season(folders: &[&str]) -> Option<u32> {
    folders.iter().rev().find_map(|folder| {
        let name = folder.trim();
        if SPECIALS_FOLDER.is_match(name) {
            return Some(0);
        }
        SEASON_FOLDER.captures(name).map(|c| number(&c[1]))
    })
}

/// "E01E02" and "E01-E03" are runs; numbers too far apart are something else.
fn run(first: u32, rest: &[u32]) -> Vec<u32> {
    match rest.last() {
        Some(&last) if last > first && last - first < 10 => (first..=last).collect(),
        _ => vec![first],
    }
}

/// Reads the numbers that carry on from `end`, leaving out a resolution ("-1080p").
fn continued(base: &str, mut end: usize, more: &Regex) -> Vec<u32> {
    let mut numbers = Vec::new();
    while let Some(c) = more.captures(&base[end..]) {
        let stop = end + c[0].len();
        if followed_by(base, stop, |c| c.is_ascii_digit() || matches!(c, 'p' | 'P')) {
            break;
        }
        numbers.push(number(&c[1]));
        end = stop;
    }
    numbers
}

struct Numbering {
    /// What the name says before the numbers.
    before: String,
    season: Option<u32>,
    episodes: Vec<u32>,
}

/// The strictest pattern the name has wins.
fn numbering(base: &str) -> Option<Numbering> {
    if let Some(c) = S_E.captures(base) {
        let rest = continued(base, c.get(0)?.end(), &S_E_MORE);
        return Some(Numbering {
            before: base[..c.get(0)?.start()].to_string(),
            season: Some(number(&c[1])),
            episodes: run(number(&c[2]), &rest),
        });
    }
    if let Some(c) = SEASON_EPISODE.captures(base) {
        return Some(Numbering {
            before: base[..c.get(0)?.start()].to_string(),
            season: Some(number(&c[1])),
            episodes: vec![number(&c[2])],
        });
    }
    let whole = |c: &regex::Captures| {
        let end = c.get(0).expect("the match").end();
        !followed_by(base, end, |c| c.is_ascii_digit())
    };
    if let Some(c) = N_X_N.captures_iter(base).find(&whole) {
        let rest = continued(base, c.get(0)?.end(), &N_X_N_MORE);
        return Some(Numbering {
            before: base[..c.get(0)?.start()].to_string(),
            season: Some(number(&c[1])),
            episodes: run(number(&c[2]), &rest),
        });
    }
    if let Some(c) = EPISODE_ONLY.captures_iter(base).find(&whole) {
        return Some(Numbering {
            before: base[..c.get(0)?.start()].to_string(),
            season: None,
            episodes: vec![number(&c[1])],
        });
    }
    let text = spaced(base);
    if let Some(c) = DASH_NUMBER.captures(&text) {
        return Some(Numbering {
            before: text[..c.get(1)?.start()].to_string(),
            season: None,
            episodes: vec![number(&c[1])],
        });
    }
    let c = THREE_DIGITS.captures(base)?;
    if matches!((&c[1], &c[2]), ("4", "80") | ("5", "76") | ("7", "20")) {
        return None;
    }
    Some(Numbering {
        before: base[..c.get(1)?.start()].to_string(),
        season: Some(number(&c[1])),
        episodes: vec![number(&c[2])],
    })
}

/// The name's title, with the folder's year when the two agree and only the folder has one.
fn name_or_folder(named: Option<Title>, folder: Option<Title>) -> Option<Title> {
    match (named, folder) {
        (Some(mut named), Some(folder)) => {
            if named.year.is_none() && same_title(&named.name, &folder.name) {
                named.year = folder.year;
            }
            Some(named)
        }
        (named, folder) => named.or(folder),
    }
}

fn split(path: &str) -> (Vec<&str>, String) {
    let mut folders: Vec<&str> = path.split('/').collect();
    let file = folders.pop().unwrap_or_default();
    (folders, EXTENSION.replace(file, "").into_owned())
}

pub fn read_episode(path: &str) -> EpisodeName {
    let (folders, base) = split(path);
    let folder = folder_title(&folders);
    let numbers = (!is_camera(&base) && !is_random(&base))
        .then(|| numbering(&base))
        .flatten();
    match numbers {
        Some(n) => EpisodeName {
            show: name_or_folder(title_and_year(&COPY_OF.replace(&n.before, "")), folder),
            season: n.season.or_else(|| folder_season(&folders)),
            episodes: n.episodes,
        },
        None => EpisodeName {
            show: folder,
            season: folder_season(&folders),
            episodes: vec![],
        },
    }
}

pub fn read_film(path: &str) -> Option<Title> {
    let (folders, base) = split(path);
    let folder = folder_title(&folders);
    let names_nothing =
        is_camera(&base) || is_random(&base) || only_counts(&base) || NOTHING_NAME.is_match(&base);
    let named = (!names_nothing).then(|| title_and_year(&base)).flatten();
    // "Heat (1995)/heat-cd1.avi": a folder that dates the film names it better.
    if let (Some(named), Some(folder)) = (&named, &folder)
        && named.year.is_none()
        && folder.year.is_some()
    {
        return Some(folder.clone());
    }
    name_or_folder(named, folder)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn episodes() {
        type Case = (
            &'static str,
            Option<(&'static str, Option<u32>)>,
            Option<u32>,
            &'static [u32],
        );
        let cases: &[Case] = &[
            (
                "Downloads/fawlty.towers.s01e03.dvdrip.xvid-saints.avi",
                Some(("Fawlty Towers", None)),
                Some(1),
                &[3],
            ),
            (
                "Downloads/Fawlty Towers 2x05.mp4",
                Some(("Fawlty Towers", None)),
                Some(2),
                &[5],
            ),
            (
                "Downloads/Peep Show Series 4 Episode 2.mp4",
                Some(("Peep Show", None)),
                Some(4),
                &[2],
            ),
            (
                "Downloads/peep.show.501.hdtv.avi",
                Some(("Peep Show", None)),
                Some(5),
                &[1],
            ),
            (
                "Downloads/father_ted_s2e10.avi",
                Some(("Father Ted", None)),
                Some(2),
                &[10],
            ),
            (
                "Band.of.Brothers.S01E01E02.1080p.mkv",
                Some(("Band of Brothers", None)),
                Some(1),
                &[1, 2],
            ),
            (
                "Scrubs.S01E01-E03.mkv",
                Some(("Scrubs", None)),
                Some(1),
                &[1, 2, 3],
            ),
            (
                "Scrubs (2001) - S02E04 - My Big Mouth.mkv",
                Some(("Scrubs", Some(2001))),
                Some(2),
                &[4],
            ),
            (
                "Shows/The IT Crowd (2006)/Season 01/The IT Crowd - S01E01.mkv",
                Some(("The IT Crowd", Some(2006))),
                Some(1),
                &[1],
            ),
            (
                "Old/Backup 2014/TV/Firefly/01.avi",
                Some(("Firefly", None)),
                None,
                &[],
            ),
            (
                "Old/TV/Firefly/Season 1/ep3.avi",
                Some(("Firefly", None)),
                Some(1),
                &[3],
            ),
            (
                "[Group] Frieren - 07 (1080p).mkv",
                Some(("Frieren", None)),
                None,
                &[7],
            ),
            (
                "Show.Name.720p.WEB.S01E02.mkv",
                Some(("Show Name", None)),
                Some(1),
                &[2],
            ),
            (
                "Show/Show.S01E01-1080p.mkv",
                Some(("Show", None)),
                Some(1),
                &[1],
            ),
            (
                "Doctor Who (2005)/Specials/S00E01.mkv",
                Some(("Doctor Who", Some(2005))),
                Some(0),
                &[1],
            ),
            (
                "One.Piece.S01E1043.1080p.mkv",
                Some(("One Piece", None)),
                Some(1),
                &[1043],
            ),
            (
                "Pokémon/Pokémon – S01E02é.mkv",
                Some(("Pokémon", None)),
                Some(1),
                &[2],
            ),
            ("Season 01/S01E01.mkv", None, Some(1), &[1]),
            ("Downloads/ep3.mkv", None, None, &[3]),
            ("Downloads/VID_20190108_112211.mp4", None, None, &[]),
            ("Downloads/a8f3c2d1b09e.mkv", None, None, &[]),
            ("Downloads/disc2_t00.mkv", None, None, &[]),
        ];
        for (path, show, season, episodes) in cases {
            let want = EpisodeName {
                show: show.map(|(name, year)| Title {
                    name: name.into(),
                    year,
                }),
                season: *season,
                episodes: episodes.to_vec(),
            };
            assert_eq!(read_episode(path), want, "{path}");
        }
    }

    #[test]
    fn films() {
        for (path, want) in [
            (
                "dump/The.Matrix.1999.1080p.BluRay.x264-GRP.mkv",
                Some(("The Matrix", Some(1999))),
            ),
            (
                "Films/Alien (1979)/Alien (1979).mkv",
                Some(("Alien", Some(1979))),
            ),
            ("dump/rocky.avi", Some(("Rocky", None))),
            ("1917.2019.2160p.mkv", Some(("1917", Some(2019)))),
            (
                "2001 A Space Odyssey (1968).mkv",
                Some(("2001 A Space Odyssey", Some(1968))),
            ),
            ("Films/Heat (1995)/movie.mkv", Some(("Heat", Some(1995)))),
            ("Films/Heat (1995)/heat-cd1.avi", Some(("Heat", Some(1995)))),
            ("A Complete Unknown.mkv", Some(("A Complete Unknown", None))),
            (
                "Blade.Runner.1982.Extended.Remastered.mkv",
                Some(("Blade Runner", Some(1982))),
            ),
            ("alien.extended.1080p.mkv", Some(("Alien", None))),
            ("dump/home movies/DSC_0003.mp4", None),
            ("dump/disc2_t00.mkv", None),
        ] {
            let want = want.map(|(name, year)| Title {
                name: name.into(),
                year,
            });
            assert_eq!(read_film(path), want, "{path}");
        }
    }

    #[test]
    fn random_names() {
        for (name, want) in [
            ("0335b4001412", true),
            ("x7Gq2Lp9Zt4", true),
            ("fargo", false),
            ("Terminator 2", false),
            ("disc2_t00", false),
        ] {
            assert_eq!(is_random(name), want, "{name}");
        }
    }
}
