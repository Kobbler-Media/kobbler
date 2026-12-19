//! Deciding, per title, what both sides should hold after a sync.

use kobbler_db::repositories::plex_sync::WatchState;
use time::OffsetDateTime;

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
