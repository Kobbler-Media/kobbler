//! Events that exist only as a channel name: "Orlando Magic vs Charlotte Hornets @ Dec 23
//! 7:00 PM :NBA  02". Each provider feed writes them its own way, and only some name the
//! time zone. Where one does not, the zone here was settled by the same match appearing in a
//! feed that does; a feed never pinned down that way yields nothing rather than a wrong time.

use std::collections::HashMap;
use std::sync::LazyLock;

use chrono::{DateTime, Datelike, Duration, NaiveDate, TimeZone, Utc};
use chrono_tz::Tz;
use kobbler_core::programme_title::words;
use regex::{Captures, Regex};

/// Long enough for a cricket session or a card of fights, short enough that last night's
/// game is gone by morning.
const RUNS_FOR: Duration = Duration::hours(3);
/// Feeds list the build-up or the start for the same match, up to an hour or so apart.
const SAME_EVENT: Duration = Duration::hours(3);

#[derive(Debug, Clone, PartialEq)]
pub struct Listing {
    pub title: String,
    pub sides: Option<[String; 2]>,
    pub competition: Option<String>,
    pub starts_at: DateTime<Utc>,
    pub ended: bool,
}

static STATUS_ZONED: LazyLock<Regex> = LazyLock::new(|| {
    re(
        r"^(?:(LIVE|NEXT|TODAY|ENDED|END)\s*\|\s*)?(.+?)\s*\|\s*\w{3} (\d{1,2}) (\w{3}) (\d{1,2}):(\d\d) ([A-Z]{2,4}|[+-]\d\d) \(\w+\)\s*\|.*\|\s*(.+)$",
    )
});
static STATUS_GMT: LazyLock<Regex> = LazyLock::new(|| {
    re(
        r"^(LIVE|NEXT|TODAY|ENDED|END)\s*\|\s*(.+?)\s*\|(?:\s*([^|]+?)\s*\|)?\s*(?:(\d\d)-(\d\d)-(\d{4})|(\d{4})-(\d\d)-(\d\d))\s*\|\s*(\d{1,2}):(\d\d) \(GMT\)\s*\|.*\|\s*(.+)$",
    )
});
static AT_DATE: LazyLock<Regex> = LazyLock::new(|| {
    re(r"^(.+?)\s*@ (\w{3}) (\d{1,2}) (\d{1,2}):(\d\d)\s*(AM|PM)?\s*(?:-\s*(.+?))?\s*:\s*([^:]+)$")
});
static TRAILING_STAMP: LazyLock<Regex> = LazyLock::new(|| {
    re(r"^(.*?\([\w+ ]+\))\s*\|\s*(.+?)\s*\((\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):\d\d\)\s*$")
});
static SIDES: LazyLock<Regex> = LazyLock::new(|| re(r"\s+(?:vs?\.?|x|@)\s+"));
static COMPETITION: LazyLock<Regex> = LazyLock::new(|| re(r"^([^:|]{2,30}):\s+(.+)$"));
static SEASON_WEEK: LazyLock<Regex> = LazyLock::new(|| re(r"^\d{4} Week \d+\s+"));
static MATCH_NUMBER: LazyLock<Regex> =
    LazyLock::new(|| re(r"^(.+?)\s+-\s+\d+(?:st|nd|rd|th) Match\s*-\s*(.+)$"));
static STAGE: LazyLock<Regex> = LazyLock::new(|| {
    re(r"^(.+?)\s+-\s+((?:\d+(?:st|nd|rd|th)\b|day \d|(?:semi|quarter)?-?\s?finals?\b).*)$")
});
static SLOT_NUMBER: LazyLock<Regex> = LazyLock::new(|| re(r"\s+\d+$"));
static CODE_PREFIX: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[A-Z]{2,4} - ").expect("valid pattern"));

fn re(pattern: &str) -> Regex {
    Regex::new(&format!("(?i){pattern}")).expect("valid pattern")
}

pub fn looks_like_event(name: &str) -> bool {
    STATUS_ZONED.is_match(name)
        || STATUS_GMT.is_match(name)
        || AT_DATE.is_match(name)
        || TRAILING_STAMP.is_match(name)
}

pub fn parse(name: &str, now: DateTime<Utc>) -> Option<Listing> {
    if let Some(c) = STATUS_ZONED.captures(name) {
        let at = stated_zone(&c[7])?;
        let starts_at = nearest_year(now, &c[4], &c[3], hm(&c[5], &c[6], None)?, at)?;
        return listing(&c[2], None, &c[8], starts_at, ended(c.get(1)));
    }
    if let Some(c) = STATUS_GMT.captures(name) {
        let (y, m, d) = if c.get(6).is_some() {
            (6, 5, 4)
        } else {
            (7, 8, 9)
        };
        let date = NaiveDate::from_ymd_opt(num(&c, y)? as i32, num(&c, m)?, num(&c, d)?)?;
        let (h, min) = hm(&c[10], &c[11], None)?;
        let starts_at = date.and_hms_opt(h, min, 0)?.and_utc();
        let competition = c
            .get(3)
            .map(|m| m.as_str())
            .filter(|s| !s.eq_ignore_ascii_case("all"));
        return listing(&c[2], competition, &c[12], starts_at, ended(c.get(1)));
    }
    if let Some(c) = AT_DATE.captures(name) {
        let zone = feed_zone(&c[8])?;
        let time = hm(&c[4], &c[5], c.get(6).map(|m| m.as_str()))?;
        let starts_at = nearest_year(now, &c[2], &c[3], time, Zone::Named(zone))?;
        return listing(&c[1], c.get(7).map(|m| m.as_str()), &c[8], starts_at, false);
    }
    let c = TRAILING_STAMP.captures(name)?;
    let zone = feed_zone(&c[1])?;
    let date = NaiveDate::from_ymd_opt(num(&c, 3)? as i32, num(&c, 4)?, num(&c, 5)?)?;
    let (h, min) = hm(&c[6], &c[7], None)?;
    let starts_at = Zone::Named(zone).utc(date, h, min)?;
    listing(&c[2], None, &c[1], starts_at, false)
}

#[derive(Clone, Copy)]
enum Zone {
    Named(Tz),
    Offset(i64),
}

impl Zone {
    fn utc(self, date: NaiveDate, h: u32, m: u32) -> Option<DateTime<Utc>> {
        let local = date.and_hms_opt(h, m, 0)?;
        match self {
            Self::Named(tz) => Some(
                tz.from_local_datetime(&local)
                    .earliest()?
                    .with_timezone(&Utc),
            ),
            Self::Offset(hours) => Some(local.and_utc() - Duration::hours(hours)),
        }
    }
}

fn stated_zone(name: &str) -> Option<Zone> {
    if let Ok(hours) = name.parse::<i64>() {
        return Some(Zone::Offset(hours));
    }
    let zone = match name.to_ascii_uppercase().as_str() {
        "GMT" | "UTC" => return Some(Zone::Offset(0)),
        "ET" | "EST" | "EDT" => Tz::America__New_York,
        "CT" | "CDT" => Tz::America__Chicago,
        "PT" | "PST" | "PDT" => Tz::America__Los_Angeles,
        "UK" | "BST" => Tz::Europe__London,
        "CET" | "CEST" => Tz::Europe__Berlin,
        "EET" | "EEST" => Tz::Europe__Helsinki,
        "AEST" | "AEDT" => Tz::Australia__Sydney,
        _ => return None,
    };
    Some(Zone::Named(zone))
}

/// The zone of a feed that does not state one.
fn feed_zone(feed: &str) -> Option<Tz> {
    let feed = SLOT_NUMBER.replace(feed.trim(), "").to_ascii_uppercase();
    let us = ["US", "CA", "NBA", "NHL", "NCAA", "FLO COLLEGE", "FOX ONE"];
    if feed.ends_with(" USA") || us.iter().any(|p| feed.starts_with(p)) {
        return Some(Tz::America__New_York);
    }
    match feed.rsplit(' ').next()? {
        "SE" | "DK" | "NO" | "FR" | "NL" | "DE" | "ES" => Some(Tz::Europe__Berlin),
        "FI" => Some(Tz::Europe__Helsinki),
        _ => None,
    }
}

/// Names give a day and month; the year is whichever puts them closest to now.
fn nearest_year(
    now: DateTime<Utc>,
    month: &str,
    day: &str,
    (h, m): (u32, u32),
    zone: Zone,
) -> Option<DateTime<Utc>> {
    let month = month.parse::<chrono::Month>().ok()?.number_from_month();
    let day = day.parse().ok()?;
    (now.year() - 1..=now.year() + 1)
        .filter_map(|y| zone.utc(NaiveDate::from_ymd_opt(y, month, day)?, h, m))
        .min_by_key(|at| (*at - now).abs())
}

/// Some feeds write "14:30 PM"; the hour already says it.
fn hm(h: &str, m: &str, half: Option<&str>) -> Option<(u32, u32)> {
    let (mut h, m): (u32, u32) = (h.parse().ok()?, m.parse().ok()?);
    match half.map(str::to_ascii_uppercase).as_deref() {
        Some("PM") if h < 12 => h += 12,
        Some("AM") if h == 12 => h = 0,
        _ => {}
    }
    (h < 24 && m < 60).then_some((h, m))
}

fn num(c: &Captures<'_>, i: usize) -> Option<u32> {
    c.get(i)?.as_str().parse().ok()
}

fn ended(status: Option<regex::Match<'_>>) -> bool {
    status.is_some_and(|s| s.as_str().to_ascii_uppercase().starts_with("END"))
}

fn listing(
    raw: &str,
    competition: Option<&str>,
    feed: &str,
    starts_at: DateTime<Utc>,
    ended: bool,
) -> Option<Listing> {
    // "2nd Leg | Dessie vs. Burayu"
    let mut body = raw.rsplit('|').next()?.trim();
    while let Some(rest) = without_note(body) {
        body = rest;
    }
    let mut named = None;
    // The last label is the closest: "Football: NFL Football: …". A subject can sit before a
    // colon too: "Jake Paul vs. Doumbe: Weigh-In".
    while let Some(c) = COMPETITION.captures(body)
        && !SIDES.is_match(&c[1])
        && let Some(rest) = c.get(2)
    {
        named = Some(c[1].trim().to_string());
        body = rest.as_str();
    }
    if let Some(c) = MATCH_NUMBER.captures(body)
        && let Some(rest) = c.get(2)
    {
        named = Some(c[1].to_string());
        body = rest.as_str();
    }
    let mut competition = competition.map(str::to_string).or(named);
    if let Some(week) = SEASON_WEEK.find(body) {
        body = &body[week.end()..];
    }
    if several_at_once(body) {
        return None;
    }
    if feed.to_ascii_uppercase().contains("NBA") {
        competition = Some("NBA".to_string());
    }
    if SIDES.is_match(body)
        && let Some(c) = STAGE.captures(body)
        && let Some(sides) = c.get(1)
    {
        competition = Some(match competition {
            Some(name) => format!("{name}, {}", &c[2]),
            None => c[2].to_string(),
        });
        body = sides.as_str();
    }
    let parts: Vec<&str> = SIDES.split(body).collect();
    let sides = match parts[..] {
        [a, b] if !body.contains('•') => Some([tidy(a), tidy(b)]),
        _ => None,
    };
    Some(Listing {
        title: sides
            .as_ref()
            .map_or_else(|| tidy(body), |[a, b]| format!("{a} vs {b}")),
        sides,
        competition: competition.map(|c| if c.contains(' ') { tidy(&c) } else { c }),
        starts_at,
        ended,
    })
}

/// Drops a bracketed note from the end, along with any inside it: "(Nuggets vs. Warriors (ESP))".
fn without_note(body: &str) -> Option<&str> {
    let mut depth = 0;
    for (i, c) in body.char_indices().rev() {
        match c {
            ')' | ']' => depth += 1,
            '(' | '[' => depth -= 1,
            _ => {}
        }
        if depth <= 0 {
            return (depth == 0 && i > 0 && matches!(c, '(' | '[')).then(|| body[..i].trim_end());
        }
    }
    None
}

/// A whip-around channel lists its games in initials: "UTSA vs. AFA • STAN vs. ORST".
fn several_at_once(body: &str) -> bool {
    body.contains('•') && !SIDES.replace_all(body, " ").chars().any(char::is_lowercase)
}

/// "NYK - KNICKS" is Knicks, and shouting becomes a title; short all-capitals are initials.
pub fn tidy(s: &str) -> String {
    let whole = s.trim();
    let s = CODE_PREFIX.replace(whole, "");
    let initials = s.len() == whole.len() && s.chars().count() <= 4;
    if s.chars().any(char::is_lowercase) || initials {
        return s.into_owned();
    }
    let mut start = true;
    s.chars()
        .flat_map(|c| {
            let upper = start;
            start = !c.is_alphanumeric() && c != '\'' && c != '’';
            if upper {
                vec![c]
            } else {
                c.to_lowercase().collect()
            }
        })
        .collect()
}

#[derive(Debug, Clone)]
pub struct Event<C> {
    pub key: String,
    pub listing: Listing,
    pub live: bool,
    pub channels: Vec<C>,
}

/// One event per match, however many channels carry it, live first and then by start.
/// Channels keep the order they came in.
pub fn merge<C>(
    listings: impl IntoIterator<Item = (Listing, C)>,
    now: DateTime<Utc>,
    until: DateTime<Utc>,
) -> Vec<Event<C>> {
    let mut by_key: HashMap<String, Vec<Event<C>>> = HashMap::new();
    for (listing, channel) in listings {
        if listing.ended || listing.starts_at + RUNS_FOR <= now || listing.starts_at > until {
            continue;
        }
        let key = match_key(&listing);
        let same = by_key.entry(key.clone()).or_default();
        match same
            .iter_mut()
            .find(|e| (e.listing.starts_at - listing.starts_at).abs() < SAME_EVENT)
        {
            Some(event) => {
                event.channels.push(channel);
                if listing.title.len() > event.listing.title.len() {
                    event.listing.title = listing.title;
                    event.listing.sides = listing.sides;
                }
                event.listing.starts_at = event.listing.starts_at.max(listing.starts_at);
                if event.listing.competition.is_none() {
                    event.listing.competition = listing.competition;
                }
            }
            None => same.push(Event {
                key: format!("{key}@{}", listing.starts_at.timestamp()),
                live: false,
                listing,
                channels: vec![channel],
            }),
        }
    }
    let mut events: Vec<Event<C>> = by_key.into_values().flatten().collect();
    for e in &mut events {
        e.live = e.listing.starts_at <= now;
    }
    events.sort_by(|a, b| {
        b.live
            .cmp(&a.live)
            .then(a.listing.starts_at.cmp(&b.listing.starts_at))
            .then_with(|| a.key.cmp(&b.key))
    });
    events
}

/// Feeds shorten teams differently ("BKN - NETS", "Brooklyn Nets") but keep the last word.
fn match_key(listing: &Listing) -> String {
    let Some([a, b]) = &listing.sides else {
        return words(&listing.title);
    };
    let last = |s: &str| {
        let w = words(s);
        w.rsplit(' ').next().unwrap_or_default().to_string()
    };
    let mut pair = [last(a), last(b)];
    pair.sort();
    pair.join("~")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(s: &str) -> DateTime<Utc> {
        s.parse().unwrap()
    }

    fn now() -> DateTime<Utc> {
        at("2026-12-24T00:26:00Z")
    }

    #[test]
    fn every_feed_format_reads_to_the_same_clock() {
        for (name, title, competition, starts) in [
            (
                "New York Knicks vs Utah Jazz @ Dec 23 7:30 PM :NBA  07",
                "New York Knicks vs Utah Jazz",
                Some("NBA"),
                "2026-12-24T00:30:00Z",
            ),
            (
                "NEXT | NYK - KNICKS VS UTA - JAZZ | Wed 23 Dec 18:30 EST (US) | 8K EXCLUSIVE | US: NBA PASS PPV 10",
                "Knicks vs Jazz",
                Some("NBA"),
                "2026-12-23T23:30:00Z",
            ),
            (
                "US (ESPN+ 351) | NBA: Nuggets vs. Warriors (Nuggets vs. Warriors (ESP)) (2026-12-25 22:30:05)",
                "Nuggets vs Warriors",
                Some("NBA"),
                "2026-12-26T03:30:00Z",
            ),
            (
                "Next | Dessie vs. Burayu | Higher League - Ethiopia | 2026-12-22 | 12:30 (GMT) | 8K EXCLUSIVE | ES: DAZN PPV 7",
                "Dessie vs Burayu",
                Some("Higher League - Ethiopia"),
                "2026-12-22T12:30:00Z",
            ),
            (
                "End | Jake Paul vs. Doumbe: Weigh-In | all | 23-12-2026 | 00:00 (GMT) | 8K EXCLUSIVE | FR: SOCCER PPV 15",
                "Jake Paul vs Doumbe: Weigh-In",
                None,
                "2026-12-23T00:00:00Z",
            ),
            (
                "NEXT | SAC - KINGS VS DAL - MAVERICKS | Thu 24 Dec 00:00 -02 (BR) | 8K EXCLUSIVE | BR: NBA PASS PPV 14",
                "Kings vs Mavericks",
                Some("NBA"),
                "2026-12-24T02:00:00Z",
            ),
            (
                "Melsungen vs Rhein-Neckar Löwen @ Dec 23 19:55 PM :Viaplay SE  03",
                "Melsungen vs Rhein-Neckar Löwen",
                None,
                "2026-12-23T18:55:00Z",
            ),
            (
                "US (ESPN+ 10) | Baseball: Yankees vs. Mets (2026-07-04 19:00:00)",
                "Yankees vs Mets",
                Some("Baseball"),
                "2026-07-04T23:00:00Z",
            ),
        ] {
            let got = parse(name, now()).unwrap_or_else(|| panic!("no parse: {name}"));
            assert_eq!(got.title, title, "{name}");
            assert_eq!(got.competition.as_deref(), competition, "{name}");
            assert_eq!(got.starts_at, at(starts), "{name}");
        }
    }

    #[test]
    fn labels_and_shorthand_are_read_as_people_write_them() {
        for (name, title, competition) in [
            (
                "Next | 2nd Leg | Dessie vs. Burayu | Higher League - Ethiopia | 2026-12-24 | 12:30 (GMT) | 8K EXCLUSIVE | ES: DAZN PPV 7",
                "Dessie vs Burayu",
                "Higher League - Ethiopia",
            ),
            (
                "Next | Big Bash League 2026-27 - 11th Match -Melbourne Renegades vs Hobart Hurricanes | all | 24-12-2026 | 09:15 (GMT) | 8K EXCLUSIVE | CA: SOCCER PPV 35",
                "Melbourne Renegades vs Hobart Hurricanes",
                "Big Bash League 2026-27",
            ),
            (
                "Next | India vs Sri Lanka - 2nd T20I, Preview | all | 24-12-2026 | 14:20 (GMT) | 8K EXCLUSIVE | US: SOCCER PPV 52",
                "India vs Sri Lanka",
                "2nd T20I, Preview",
            ),
            (
                "Next | Copa Maria Bonita: Sport vs Piripiri (Pi) - Final | all | 24-12-2026 | 00:00 (GMT) | 8K EXCLUSIVE | BR: SOCCER PPV 3",
                "Sport vs Piripiri (Pi)",
                "Copa Maria Bonita, Final",
            ),
            (
                "US (ESPN+ 12) | NCAAM: Idaho vs. Arizona State (2026-12-23 20:00:00)",
                "Idaho vs Arizona State",
                "NCAAM",
            ),
            (
                "US (ESPN+ 354) | Football: NFL Football: 2026 Week 16 Green Bay Packers vs. Chicago Bears (NFL Football: 2026 Week 16 Green Bay Packers vs. Chicago Bears) (2026-12-26 00:30:00)",
                "Green Bay Packers vs Chicago Bears",
                "NFL Football",
            ),
        ] {
            let got = parse(name, now()).unwrap_or_else(|| panic!("no parse: {name}"));
            assert_eq!(got.title, title, "{name}");
            assert_eq!(got.competition.as_deref(), Some(competition), "{name}");
        }
    }

    #[test]
    fn unknown_zones_and_several_games_at_once_are_left_out() {
        for name in [
            "Studiolähetys: Teivo ja Bollnäs @ Dec 23 20:00 PM :Ruutu  01",
            "(Fanatiz 047) | Vitória vs Cruzeiro (2027-01-26 19:00:15)",
            "TNT Sports 2",
            "US (ESPN+ 30) | NCAA Football: UTSA vs. AFA • STAN vs. ORST (2026-12-23 19:30:00)",
        ] {
            assert_eq!(parse(name, now()), None, "{name}");
        }
    }

    #[test]
    fn the_year_is_the_one_closest_to_now() {
        let got = parse("A vs B @ Jan 2 7:00 PM :NBA  02", now()).unwrap();
        assert_eq!(got.starts_at, at("2027-01-03T00:00:00Z"));
    }

    #[test]
    fn one_event_per_match_live_first() {
        let names = [
            "Phoenix Suns vs Indiana Pacers @ Dec 23 9:00 PM :NBA  12",
            "Brooklyn Nets vs San Antonio Spurs @ Dec 23 7:30 PM :NBA  05",
            "NEXT | BKN - NETS VS SAS - SPURS | Wed 23 Dec 18:30 EST (US) | 8K EXCLUSIVE | US: NBA PASS PPV 8",
            "Orlando Magic vs Charlotte Hornets @ Dec 23 7:00 PM :NBA  02",
            "Utah Jazz vs Boston Celtics @ Dec 22 7:00 PM :NBA  03",
            "ENDED | OHIO VS. ROBERT MORRIS | Wed 23 Dec 19:00 EST (US) | 8K EXCLUSIVE | US: ESPN+ PPV 9",
        ];
        let events = merge(
            names.iter().filter_map(|n| Some((parse(n, now())?, *n))),
            now(),
            now() + Duration::hours(30),
        );
        let got: Vec<_> = events
            .iter()
            .map(|e| (e.listing.title.as_str(), e.live, e.channels.len()))
            .collect();
        assert_eq!(
            got,
            [
                ("Orlando Magic vs Charlotte Hornets", true, 1),
                ("Brooklyn Nets vs San Antonio Spurs", false, 2),
                ("Phoenix Suns vs Indiana Pacers", false, 1),
            ]
        );
    }
}
