//! What an IPTV "channel" really is. Providers use the channel list for everything: real
//! channels, one-off events, channels that loop a single show, headings, and empty slots
//! waiting for the next event.

use std::sync::LazyLock;

use kobbler_db::repositories::{self, iptv_channels};
use regex::Regex;
use sqlx::PgPool;

use super::events;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ChannelKind {
    Channel,
    Event,
    AlwaysOn,
    Empty,
}

impl ChannelKind {
    pub const ALL: [Self; 4] = [Self::Channel, Self::Event, Self::AlwaysOn, Self::Empty];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Channel => "channel",
            Self::Event => "event",
            Self::AlwaysOn => "always_on",
            Self::Empty => "empty",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|k| k.as_str() == s)
    }
}

/// Headings ("##### UK SPORT #####"), "no event" slots, and slots dated 2098 or 2099.
static EMPTY: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)^\s*#{2,}.*#{2,}\s*$|\bno event\b|\(20(98|99)-\d\d-\d\d|^[\s\-=*_#|]*$")
        .expect("valid pattern")
});

static ALWAYS_ON: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^\s*(?:[A-Z]{2,4}\s*[|:]\s*)?24/7\s*[:|]?\s*(.+)$").expect("valid pattern")
});

pub fn classify(name: &str) -> ChannelKind {
    if EMPTY.is_match(name) {
        ChannelKind::Empty
    } else if always_on_title(name).is_some() {
        ChannelKind::AlwaysOn
    } else if events::looks_like_event(name) {
        ChannelKind::Event
    } else {
        ChannelKind::Channel
    }
}

/// The show a round-the-clock channel plays.
pub fn always_on_title(name: &str) -> Option<&str> {
    ALWAYS_ON
        .captures(name)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().trim())
        .filter(|t| !t.is_empty())
}

/// Sorts every channel whose stored kind no longer fits its name. Returns how many moved.
pub async fn refresh(pool: &PgPool) -> repositories::Result<u64> {
    let (ids, kinds): (Vec<_>, Vec<_>) = iptv_channels::list_kinds(pool)
        .await?
        .into_iter()
        .filter_map(|c| {
            let kind = classify(&c.name).as_str();
            (kind != c.kind).then(|| (c.id, kind.to_string()))
        })
        .unzip();
    if ids.is_empty() {
        return Ok(0);
    }
    iptv_channels::set_kinds(pool, &ids, &kinds).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn real_names_are_sorted_into_kinds() {
        use ChannelKind::*;
        for (name, want) in [
            ("##### NBC MISSOURI #####", Empty),
            ("### NETFLIX ON AIR ᴿᴬᵂ ⁶⁰ᶠᵖˢ ###", Empty),
            (
                "- NO EVENT STREAMING - | 8K EXCLUSIVE | US: ESPN+ PPV 552",
                Empty,
            ),
            ("(FLSP 513) |  (2098-12-31 08:01:26)", Empty),
            ("24/7 THE SIMPSONS", AlwaysOn),
            ("24/7: LOST", AlwaysOn),
            ("UK| 24/7 CRIME MOVIES", AlwaysOn),
            (
                "Orlando Magic vs Charlotte Hornets @ Dec 23 7:00 PM :NBA  02",
                Event,
            ),
            (
                "End | Jake Paul vs. Doumbe: Weigh-In | all | 23-12-2026 | 00:00 (GMT) | 8K EXCLUSIVE | FR: SOCCER PPV 15",
                Event,
            ),
            ("US| NBC 24 TOLEDO OH (WNWO)", Channel),
            ("TNT Sports 2", Channel),
            ("AU| KAYO - FOX SPORTS 505", Channel),
            ("KVHF-LD 4.2", Channel),
        ] {
            assert_eq!(classify(name), want, "{name}");
        }
        assert_eq!(
            always_on_title("UK| 24/7 CRIME MOVIES"),
            Some("CRIME MOVIES")
        );
    }
}
