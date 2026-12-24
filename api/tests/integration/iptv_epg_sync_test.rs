//! A channel merged from several provider streams still has one guide.

use time::{Duration, OffsetDateTime};
use uuid::Uuid;
use wiremock::MockServer;

use crate::common::iptv_rig::{Source, add_source, iptv_channel};
use crate::common::*;

type Listing<'a> = (&'a str, &'a str, i64, i64);

struct Guide {
    server: TestServer,
    channel: Uuid,
    midnight: OffsetDateTime,
}

impl Guide {
    /// A channel whose streams carry these guides, best stream first.
    async fn of(guides: &[&str]) -> Self {
        let server = TestServer::start_api_only().await;
        let provider = MockServer::start().await;
        let channel = iptv_channel(&server, &provider, b"live").await;
        for (i, guide) in guides.iter().enumerate() {
            let source = add_source(
                &server,
                channel,
                &provider.uri(),
                Source {
                    stream: i as i64 + 2,
                    ..Default::default()
                },
            )
            .await;
            sqlx::query("UPDATE iptv_sources SET epg_channel_id = $2, priority = $3 WHERE id = $1")
                .bind(source)
                .bind(guide)
                .bind(i as i32)
                .execute(&server.pool)
                .await
                .unwrap();
        }
        let midnight =
            (OffsetDateTime::now_utc() + Duration::days(1)).replace_time(time::Time::MIDNIGHT);
        Self {
            server,
            channel,
            midnight,
        }
    }

    /// Syncs these (guide, title, from, to) listings, in hours after midnight.
    async fn sync(&self, listings: &[Listing<'_>]) {
        let at = |hours: i64| {
            let t = self.midnight + Duration::hours(hours);
            format!(
                "{:04}{:02}{:02}{:02}0000 +0000",
                t.year(),
                t.month() as u8,
                t.day(),
                t.hour()
            )
        };
        let programmes: String = listings
            .iter()
            .map(|(guide, title, from, to)| {
                format!(
                    r#"<programme channel="{guide}" start="{}" stop="{}"><title>{title}</title></programme>"#,
                    at(*from),
                    at(*to)
                )
            })
            .collect();
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("epg.xml");
        std::fs::write(&path, format!("<tv>{programmes}</tv>")).unwrap();
        kobbler_livetv::iptv::epg::sync_epg_from_file(&self.server.pool, &path)
            .await
            .unwrap();
    }

    async fn listed(&self) -> Vec<(String, i64, i64)> {
        let rows: Vec<(String, OffsetDateTime, OffsetDateTime)> = sqlx::query_as(
            "SELECT title, start_time, stop_time FROM iptv_epg WHERE channel_id = $1 ORDER BY start_time, stop_time",
        )
        .bind(self.channel)
        .fetch_all(&self.server.pool)
        .await
        .unwrap();
        rows.into_iter()
            .map(|(title, from, to)| {
                (
                    title,
                    (from - self.midnight).whole_hours(),
                    (to - self.midnight).whole_hours(),
                )
            })
            .collect()
    }
}

fn rows(listings: &[(&str, i64, i64)]) -> Vec<(String, i64, i64)> {
    listings
        .iter()
        .map(|(t, a, b)| (t.to_string(), *a, *b))
        .collect()
}

#[tokio::test]
async fn a_merged_channel_lists_its_best_streams_guide_alone() {
    let guide = Guide::of(&["silent", "west", "east"]).await;
    guide
        .sync(&[
            ("east", "Breakfast", 0, 2),
            ("west", "Late News", 0, 1),
            ("west", "Repeat", 1, 3),
            ("east", "Morning", 2, 3),
        ])
        .await;
    assert_eq!(
        guide.listed().await,
        rows(&[("Late News", 0, 1), ("Repeat", 1, 3)])
    );
}

#[tokio::test]
async fn listings_that_run_into_each_other_are_cut_where_the_next_begins() {
    let guide = Guide::of(&["west"]).await;
    guide
        .sync(&[
            ("west", "All Day", 0, 8),
            ("west", "Lunch", 4, 5),
            ("west", "Lunch, long", 4, 6),
        ])
        .await;
    assert_eq!(
        guide.listed().await,
        rows(&[("All Day", 0, 4), ("Lunch", 4, 5)])
    );
}

#[tokio::test]
async fn a_sync_replaces_what_it_covers_and_keeps_the_rest() {
    let guide = Guide::of(&["west"]).await;
    guide
        .sync(&[
            ("west", "Earlier", 0, 1),
            ("west", "News", 1, 2),
            ("west", "Film", 2, 4),
        ])
        .await;
    let kept: Uuid = sqlx::query_scalar("SELECT id FROM iptv_epg WHERE title = 'News'")
        .fetch_one(&guide.server.pool)
        .await
        .unwrap();
    guide
        .sync(&[("west", "News", 1, 2), ("west", "Match", 2, 5)])
        .await;
    assert_eq!(
        guide.listed().await,
        rows(&[("Earlier", 0, 1), ("News", 1, 2), ("Match", 2, 5)])
    );
    let after: Uuid = sqlx::query_scalar("SELECT id FROM iptv_epg WHERE title = 'News'")
        .fetch_one(&guide.server.pool)
        .await
        .unwrap();
    assert_eq!(after, kept);
}

#[tokio::test]
async fn channels_that_share_a_guide_all_list_it() {
    let guide = Guide::of(&["shared"]).await;
    let provider = MockServer::start().await;
    let twin = iptv_channel(&guide.server, &provider, b"live").await;
    sqlx::query("UPDATE iptv_sources SET epg_channel_id = 'shared' WHERE channel_id = $1")
        .bind(twin)
        .execute(&guide.server.pool)
        .await
        .unwrap();
    guide.sync(&[("shared", "News", 0, 1)]).await;
    let listing: Vec<Uuid> =
        sqlx::query_scalar("SELECT channel_id FROM iptv_epg WHERE title = 'News'")
            .fetch_all(&guide.server.pool)
            .await
            .unwrap();
    assert_eq!(listing.len(), 2);
    assert!(listing.contains(&twin) && listing.contains(&guide.channel));
}
