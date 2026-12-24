//! Channel stacking. A broadcaster puts one schedule out as several services — an
//! H.264 HD, an MPEG-2 SD and a regional copy on another mux — and the guide cannot
//! tell them apart, so a viewer is shown the same programme three times. Channels whose
//! next day of guide is identical are one stack, shown as its best member, with the
//! rest kept as tune fallbacks. A service the guide says nothing about joins the stack
//! of its namesake ("SBS ONE HD" that of "SBS ONE").

use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::{Duration, Instant};

use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

use kobbler_core::programme_title::words;
use kobbler_db::repositories;
use kobbler_db::repositories::livetv_channels;

const WINDOW_HOURS: i64 = 24;
/// One or two entries is a placeholder ("Programme information unavailable"), which a
/// dozen unrelated channels share.
const MIN_ENTRIES: i64 = 3;
/// Guide sync runs a few times a day; a minute of staleness is invisible.
const TTL: Duration = Duration::from_secs(60);

#[derive(Debug)]
struct Stack {
    /// The shown channel first. It always has listings, or its row would be blank.
    shown: Vec<Uuid>,
    best_first: Vec<Uuid>,
    sort_order: i32,
    lcn: Option<i32>,
}

#[derive(Debug, Default)]
pub struct Stacks {
    members: HashMap<Uuid, Arc<Stack>>,
    favourite: HashSet<Uuid>,
    superseded: HashSet<Uuid>,
}

impl Stacks {
    pub fn build(
        channels: &[livetv_channels::ChannelRow],
        fingerprints: &[(Uuid, String)],
    ) -> Self {
        let by_id: HashMap<Uuid, &livetv_channels::ChannelRow> =
            channels.iter().map(|c| (c.id, c)).collect();
        let mut groups: HashMap<(&str, &str), Vec<&livetv_channels::ChannelRow>> = HashMap::new();
        for (id, fingerprint) in fingerprints {
            if let Some(row) = by_id.get(id).filter(|c| c.enabled) {
                groups
                    .entry((row.kind.as_str(), fingerprint.as_str()))
                    .or_default()
                    .push(row);
            }
        }

        let listed: HashSet<Uuid> = fingerprints.iter().map(|(id, _)| *id).collect();
        let mut groups: Vec<_> = groups.into_values().collect();
        let names: Vec<(&str, HashSet<String>)> = groups
            .iter()
            .map(|g| (g[0].kind.as_str(), g.iter().map(|c| base_name(c)).collect()))
            .collect();
        let mut blank: HashMap<(&str, String), Vec<&livetv_channels::ChannelRow>> = HashMap::new();
        for row in channels
            .iter()
            .filter(|c| c.enabled && !listed.contains(&c.id))
        {
            let name = base_name(row);
            let mut twins = names
                .iter()
                .enumerate()
                .filter(|(_, (kind, names))| *kind == row.kind && names.contains(&name))
                .map(|(i, _)| i);
            match (twins.next(), twins.next()) {
                (Some(i), None) => groups[i].push(row),
                (None, _) => blank
                    .entry((row.kind.as_str(), name))
                    .or_default()
                    .push(row),
                _ => {}
            }
        }
        groups.extend(blank.into_values());

        let mut stacks = Stacks::default();
        for mut group in groups.into_iter().filter(|g| g.len() > 1) {
            group.sort_by(|a, b| preference(a, b));
            let best_first = group.iter().map(|c| c.id).collect();
            group.sort_by_key(|c| !listed.contains(&c.id));
            let stack = Arc::new(Stack {
                shown: group.iter().map(|c| c.id).collect(),
                best_first,
                sort_order: group.iter().map(|c| c.sort_order).min().unwrap_or_default(),
                lcn: group.iter().filter_map(|c| c.lcn).min(),
            });
            if group.iter().any(|c| c.favourite) {
                stacks.favourite.insert(stack.shown[0]);
            }
            for id in &stack.shown {
                stacks.members.insert(*id, stack.clone());
            }
        }
        stacks
    }

    /// The number a stack goes by: its lowest, so ABC stays on 2 though its HD copy on 20
    /// is the one shown.
    pub fn lcn(&self, id: Uuid) -> Option<i32> {
        self.members.get(&id)?.lcn
    }

    /// Drops all but the shown member of each stack, and puts what is left in guide order.
    pub fn arrange(&self, channels: &mut Vec<livetv_channels::ChannelRow>) {
        channels.retain(|c| !self.is_hidden(c.id));
        channels.sort_by_key(|c| self.place(c));
    }

    pub fn place(&self, c: &livetv_channels::ChannelRow) -> (i32, i32, Uuid) {
        let sort_order = self
            .members
            .get(&c.id)
            .map_or(c.sort_order, |s| s.sort_order);
        (
            sort_order,
            self.lcn(c.id).or(c.lcn).unwrap_or(i32::MAX),
            c.id,
        )
    }

    pub fn is_hidden(&self, id: Uuid) -> bool {
        self.superseded.contains(&id) || self.members.get(&id).is_some_and(|s| s.shown[0] != id)
    }

    /// Empty for anything but a stack's primary.
    pub fn alternates(&self, id: Uuid) -> &[Uuid] {
        match self.members.get(&id) {
            Some(s) if s.shown[0] == id => &s.shown[1..],
            _ => &[],
        }
    }

    /// What to tune for `id`, in order. The shown channel stands for its stack, so the best
    /// member goes first; a member picked by hand goes ahead of the rest.
    pub fn tune_order(&self, id: Uuid) -> Vec<Uuid> {
        let Some(stack) = self.members.get(&id) else {
            return vec![id];
        };
        let mut order = stack.best_first.clone();
        if stack.shown[0] != id {
            order.sort_by_key(|m| *m != id);
        }
        order
    }

    pub fn hidden_ids(&self) -> Vec<Uuid> {
        self.members
            .iter()
            .filter(|(id, s)| s.shown[0] != **id)
            .map(|(id, _)| *id)
            .chain(self.superseded.iter().copied())
            .collect()
    }

    pub fn any_favourite(&self, id: Uuid) -> bool {
        self.favourite.contains(&id)
    }
}

/// A service's name without the words for its picture: "7HD Gippsland" is "7 gippsland".
fn base_name(row: &livetv_channels::ChannelRow) -> String {
    let name = livetv_channels::display_name(
        row.display_name.as_deref(),
        row.scan_name.as_deref(),
        row.callsign.as_deref(),
    );
    words(&name)
        .split(' ')
        .map(|w| {
            ["uhd", "fhd", "hd", "sd", "4k"]
                .iter()
                .find_map(|q| w.strip_suffix(q))
                .unwrap_or(w)
        })
        .filter(|w| !w.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

fn codec_rank(codec: Option<&str>) -> u8 {
    match codec.unwrap_or("").to_ascii_uppercase().as_str() {
        "H264" | "AVC" | "HEVC" | "H265" => 0,
        "MPEG2" => 2,
        _ => 1,
    }
}

/// Best first: HD, a modern codec, the cleaner signal, a favourite, the lower LCN.
pub fn preference(a: &livetv_channels::ChannelRow, b: &livetv_channels::ChannelRow) -> Ordering {
    b.hd.cmp(&a.hd)
        .then_with(|| {
            codec_rank(a.video_codec.as_deref()).cmp(&codec_rank(b.video_codec.as_deref()))
        })
        .then_with(|| {
            b.signal_quality
                .unwrap_or(0)
                .cmp(&a.signal_quality.unwrap_or(0))
        })
        .then_with(|| {
            b.signal_strength
                .unwrap_or(0)
                .cmp(&a.signal_strength.unwrap_or(0))
        })
        .then_with(|| b.favourite.cmp(&a.favourite))
        .then_with(|| a.lcn.unwrap_or(i32::MAX).cmp(&b.lcn.unwrap_or(i32::MAX)))
        .then_with(|| a.id.cmp(&b.id))
}

pub async fn compute(pool: &PgPool) -> repositories::Result<Stacks> {
    let now = OffsetDateTime::now_utc();
    let fingerprints = livetv_channels::guide_fingerprints(
        pool,
        now,
        now + time::Duration::hours(WINDOW_HOURS),
        MIN_ENTRIES,
    )
    .await?;
    let mut stacks = if fingerprints.is_empty() {
        Stacks::default()
    } else {
        let channels = livetv_channels::list_for_guide(pool, None, true).await?;
        Stacks::build(&channels, &fingerprints)
    };
    stacks.superseded = livetv_channels::superseded(pool)
        .await?
        .into_iter()
        .collect();
    Ok(stacks)
}

#[derive(Default)]
pub struct StackCache {
    cached: tokio::sync::Mutex<Option<(Instant, Arc<Stacks>)>>,
}

impl StackCache {
    pub async fn get(&self, pool: &PgPool) -> repositories::Result<Arc<Stacks>> {
        let mut cached = self.cached.lock().await;
        if let Some((at, stacks)) = cached.as_ref()
            && at.elapsed() < TTL
        {
            return Ok(stacks.clone());
        }
        let stacks = Arc::new(compute(pool).await?);
        *cached = Some((Instant::now(), stacks.clone()));
        Ok(stacks)
    }

    pub async fn invalidate(&self) {
        *self.cached.lock().await = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn channel(lcn: i32, hd: bool, codec: &str, quality: i32) -> livetv_channels::ChannelRow {
        let now = OffsetDateTime::now_utc();
        livetv_channels::ChannelRow {
            id: Uuid::new_v4(),
            tuner_id: Uuid::nil(),
            lcn: Some(lcn),
            scan_name: None,
            callsign: None,
            frequency: 0,
            program_number: lcn,
            onid: None,
            tsid: None,
            modulation: None,
            video_codec: Some(codec.to_string()),
            audio_codec: None,
            hd,
            signal_strength: Some(100),
            signal_quality: Some(quality),
            last_seen_at: None,
            enabled: true,
            favourite: false,
            sort_order: 0,
            display_name: None,
            logo_url: None,
            kind: "tv".to_string(),
            region: None,
            network: None,
            created_at: now,
            updated_at: now,
        }
    }

    #[test]
    fn hd_h264_leads_then_signal_then_lcn() {
        let sd = channel(61, false, "MPEG2", 100);
        let hd_weak = channel(6, true, "H264", 40);
        let hd_strong = channel(60, true, "H264", 90);
        let mut favourite_sd = channel(7, false, "MPEG2", 100);
        favourite_sd.favourite = true;
        let channels = vec![
            sd.clone(),
            hd_weak.clone(),
            hd_strong.clone(),
            favourite_sd.clone(),
        ];
        let fp: Vec<(Uuid, String)> = channels.iter().map(|c| (c.id, "x".to_string())).collect();
        let stacks = Stacks::build(&channels, &fp);
        assert_eq!(
            stacks.alternates(hd_strong.id),
            &[hd_weak.id, favourite_sd.id, sd.id]
        );
        assert!(stacks.is_hidden(sd.id));
        assert!(!stacks.is_hidden(hd_strong.id));
        assert!(stacks.any_favourite(hd_strong.id));
        assert_eq!(
            stacks.tune_order(sd.id),
            [sd.id, hd_strong.id, hd_weak.id, favourite_sd.id]
        );
        assert_eq!(stacks.tune_order(hd_strong.id)[0], hd_strong.id);
    }

    fn named(name: &str, hd: bool) -> livetv_channels::ChannelRow {
        let mut c = channel(1, hd, if hd { "H264" } else { "MPEG2" }, 100);
        c.scan_name = Some(name.to_string());
        c
    }

    #[test]
    fn a_service_without_listings_joins_its_namesake_and_is_tuned_when_better() {
        let sd = named("SBS ONE", false);
        let hd = named("SBS ONE HD", true);
        let stranger = named("SBS Food", false);
        let seven = [named("7 Regional", false), named("7 Regional", false)];
        let ambiguous = named("7HD Regional", true);
        let shopping = [named("TVSN", false), named("TVSN", false)];
        let channels = [
            vec![sd.clone(), hd.clone(), stranger.clone(), ambiguous.clone()],
            seven.to_vec(),
            shopping.to_vec(),
        ]
        .concat();
        let fp = vec![
            (sd.id, "a".to_string()),
            (seven[0].id, "b".to_string()),
            (seven[1].id, "c".to_string()),
        ];
        let stacks = Stacks::build(&channels, &fp);
        assert!(stacks.is_hidden(hd.id), "the row with listings is shown");
        assert_eq!(stacks.hidden_ids().len(), 2, "blank namesakes share a row");
        assert!(shopping.iter().any(|c| stacks.is_hidden(c.id)));
        assert_eq!(stacks.tune_order(sd.id), [hd.id, sd.id]);
        assert_eq!(stacks.tune_order(hd.id), [hd.id, sd.id]);
        assert_eq!(stacks.tune_order(stranger.id), [stranger.id]);
        assert_eq!(stacks.tune_order(ambiguous.id), [ambiguous.id]);
    }

    #[test]
    fn a_stack_keeps_the_lowest_number_and_its_place() {
        let (abc, abc_hd) = (
            channel(2, false, "MPEG2", 100),
            channel(20, true, "H264", 100),
        );
        let ten = channel(10, true, "H264", 100);
        let mut channels = vec![abc.clone(), ten.clone(), abc_hd.clone()];
        let fp = vec![
            (abc.id, "a".to_string()),
            (abc_hd.id, "a".to_string()),
            (ten.id, "b".to_string()),
        ];
        let stacks = Stacks::build(&channels, &fp);
        stacks.arrange(&mut channels);
        let ids: Vec<Uuid> = channels.iter().map(|c| c.id).collect();
        assert_eq!(ids, [abc_hd.id, ten.id]);
        assert_eq!(stacks.lcn(abc_hd.id), Some(2));
        assert_eq!(stacks.lcn(ten.id), None);
    }

    #[test]
    fn radio_never_stacks_with_tv_and_a_lone_channel_is_no_stack() {
        let tv = channel(1, true, "H264", 100);
        let mut radio = channel(200, false, "", 100);
        radio.kind = "radio".to_string();
        let other = channel(2, true, "H264", 100);
        let channels = vec![tv.clone(), radio.clone(), other.clone()];
        let fp = vec![
            (tv.id, "a".to_string()),
            (radio.id, "a".to_string()),
            (other.id, "b".to_string()),
        ];
        let stacks = Stacks::build(&channels, &fp);
        assert!(stacks.hidden_ids().is_empty());
        assert!(stacks.alternates(tv.id).is_empty());
    }
}
