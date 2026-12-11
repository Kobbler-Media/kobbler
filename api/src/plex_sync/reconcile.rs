//! Deciding, per title, what both sides should hold after a sync.

use time::OffsetDateTime;

/// Positions closer than this are the same position: Plex keeps milliseconds, kobbler seconds,
/// and players save on their own cadence.
const POSITION_TOLERANCE_SECONDS: i32 = 10;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WatchState {
    pub watched: bool,
    pub position_seconds: Option<i32>,
}

impl WatchState {
    pub const EMPTY: Self = Self {
        watched: false,
        position_seconds: None,
    };

    /// A watched title's position is not synced: kobbler leaves the finishing position behind
    /// when it marks a title watched and Plex clears it, so comparing them would flap forever.
    pub fn new(watched: bool, position_seconds: Option<i32>) -> Self {
        Self {
            watched,
            position_seconds: position_seconds
                .filter(|&p| !watched && p >= POSITION_TOLERANCE_SECONDS),
        }
    }

    pub fn is_empty(&self) -> bool {
        self.same(&Self::EMPTY)
    }

    pub fn same(&self, other: &Self) -> bool {
        self.watched == other.watched
            && match (self.position_seconds, other.position_seconds) {
                (None, None) => true,
                (Some(a), Some(b)) => (a - b).abs() < POSITION_TOLERANCE_SECONDS,
                _ => false,
            }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Observed {
    pub state: WatchState,
    pub changed_at: Option<OffsetDateTime>,
}

#[derive(Debug, Clone, Copy)]
pub struct Plan {
    pub target: WatchState,
    pub to_plex: bool,
    pub to_kobbler: bool,
}

/// With nothing agreed yet, a title watched on either side is watched, and the position comes
/// from whichever side played it last. After that, whichever side moved away from the agreed
/// state wins, and when both did the more recent one does.
pub fn reconcile(plex: Observed, kobbler: Observed, baseline: Option<WatchState>) -> Plan {
    let newer = if plex.changed_at > kobbler.changed_at {
        plex
    } else {
        kobbler
    };
    let target = match baseline {
        None => WatchState::new(
            plex.state.watched || kobbler.state.watched,
            newer.state.position_seconds,
        ),
        Some(agreed) => match (!plex.state.same(&agreed), !kobbler.state.same(&agreed)) {
            (true, false) => plex.state,
            (false, true) => kobbler.state,
            (true, true) => newer.state,
            (false, false) => agreed,
        },
    };
    Plan {
        target,
        to_plex: !plex.state.same(&target),
        to_kobbler: !kobbler.state.same(&target),
    }
}
