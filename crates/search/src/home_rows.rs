//! The discover rows of Home, in the order an admin put them.

use kobbler_core::runtime_config::DiscoverStreamingService;
use kobbler_core::sections::SectionSet;
use kobbler_db::repositories::home_rows::{self as saved, HomeRow};
use kobbler_metadata::video_metadata::tmdb::title_lists::TitleList;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::PgPool;
use std::collections::HashSet;
use uuid::Uuid;

use crate::list_params::{ListParams, Usual, list_named};
use crate::title_lists::NEW_RELEASES;

pub const CUSTOM_PREFIX: &str = "custom_";
pub const SERVICE_PREFIX: &str = "service_";
/// The id of the row, and the name of its list.
const UPCOMING: &str = "upcoming";
const MAX_CUSTOM: usize = 30;

#[derive(Debug, Clone, Serialize)]
pub struct Row {
    pub id: String,
    pub title: String,
    pub hidden: bool,
    /// Made here rather than one of the usual rows.
    pub custom: bool,
    #[serde(flatten)]
    pub see_all: SeeAll,
}

/// The whole list a row is the start of, and what narrows it to that row.
#[derive(Debug, Clone, Serialize)]
pub struct SeeAll {
    pub list: String,
    pub params: ListParams,
}

impl SeeAll {
    pub fn title_list(&self) -> TitleList {
        list_named(&self.list).unwrap_or(TitleList::Popular)
    }
}

#[derive(Debug, Deserialize)]
pub struct RowInput {
    pub id: Option<String>,
    #[serde(default)]
    pub hidden: bool,
    pub title: Option<String>,
    pub list: Option<String>,
    pub params: Option<ListParams>,
}

fn usual(services: &[DiscoverStreamingService]) -> Vec<Row> {
    let row = |id: &str, title: String, list: &str, params: ListParams| Row {
        id: id.to_string(),
        title,
        hidden: false,
        custom: false,
        see_all: SeeAll {
            list: list.to_string(),
            params,
        },
    };
    let of_type = |t: &str| ListParams {
        title_type: Some(t.to_string()),
        ..Default::default()
    };
    let mut rows = vec![
        row(
            NEW_RELEASES,
            "New Releases".into(),
            "new",
            ListParams::default(),
        ),
        row(
            "trending_tv",
            "Trending TV Shows".into(),
            "trending",
            of_type("tv"),
        ),
        row(
            "popular_tv",
            "Popular TV Shows".into(),
            "popular",
            of_type("tv"),
        ),
        row(
            "trending_movies",
            "Trending Movies".into(),
            "trending",
            of_type("movie"),
        ),
        row(
            "popular_movies",
            "Popular Movies".into(),
            "popular",
            of_type("movie"),
        ),
    ];
    rows.extend(services.iter().map(|s| {
        row(
            &format!("{SERVICE_PREFIX}{}", s.id),
            format!("Popular on {}", s.name),
            "popular",
            ListParams {
                service: Some(s.id.to_string()),
                ..Default::default()
            },
        )
    }));
    rows
}

/// Every row, arranged ones first and the rest after them in their usual order.
pub async fn layout(
    pool: &PgPool,
    services: &[DiscoverStreamingService],
) -> kobbler_db::repositories::Result<Vec<Row>> {
    let mut usual = usual(services);
    let mut rows = Vec::new();
    for kept in saved::list(pool).await? {
        if let Some(at) = usual.iter().position(|row| row.id == kept.id) {
            let mut row = usual.remove(at);
            row.hidden = kept.hidden;
            rows.push(row);
        } else if let (Some(title), Some(list)) = (kept.title, kept.list) {
            let params = kept.params.and_then(|p| serde_json::from_value(p).ok());
            rows.push(Row {
                id: kept.id,
                title,
                hidden: kept.hidden,
                custom: true,
                see_all: SeeAll {
                    list,
                    params: params.unwrap_or_default(),
                },
            });
        }
    }
    rows.extend(usual);
    Ok(rows)
}

/// Every row for the Discover page: Home's, hidden ones too, and what is still to come.
pub async fn browse_layout(
    pool: &PgPool,
    services: &[DiscoverStreamingService],
) -> kobbler_db::repositories::Result<Vec<Row>> {
    let mut rows = layout(pool, services).await?;
    let after_new = rows
        .iter()
        .position(|row| row.id == NEW_RELEASES)
        .map_or(0, |at| at + 1);
    rows.insert(
        after_new,
        Row {
            id: UPCOMING.into(),
            title: "Upcoming".into(),
            hidden: false,
            custom: false,
            see_all: SeeAll {
                list: UPCOMING.into(),
                params: ListParams::default(),
            },
        },
    );
    Ok(rows)
}

/// Checks an arrangement and turns it into what is stored. `Err` says what is wrong with it.
pub fn arrange(
    input: Vec<RowInput>,
    services: &[DiscoverStreamingService],
) -> Result<Vec<HomeRow>, String> {
    let usual: HashSet<String> = usual(services).into_iter().map(|row| row.id).collect();
    let mut seen = HashSet::new();
    let mut rows = Vec::with_capacity(input.len());
    for row in input {
        let known = row.id.as_ref().is_some_and(|id| usual.contains(id));
        let made_here = row.id.as_ref().is_none_or(|id| {
            id.strip_prefix(CUSTOM_PREFIX)
                .is_some_and(|rest| Uuid::parse_str(rest).is_ok())
        });
        let kept = if known {
            HomeRow {
                id: row.id.unwrap_or_default(),
                hidden: row.hidden,
                title: None,
                list: None,
                params: None,
            }
        } else if made_here {
            let title = row.title.unwrap_or_default().trim().to_string();
            if title.is_empty() {
                return Err("A row needs a name".into());
            }
            let list = row.list.unwrap_or_default();
            let named = list_named(&list).ok_or(format!("Unknown list: {list}"))?;
            let params = row.params.unwrap_or_default();
            params.filter(named, &Usual::default(), SectionSet::ALL)?;
            HomeRow {
                id: row
                    .id
                    .unwrap_or_else(|| format!("{CUSTOM_PREFIX}{}", Uuid::now_v7())),
                hidden: row.hidden,
                title: Some(title),
                list: Some(list),
                params: Some(json!(params)),
            }
        } else {
            return Err(format!("Unknown row: {}", row.id.unwrap_or_default()));
        };
        if !seen.insert(kept.id.clone()) {
            return Err(format!("Row listed twice: {}", kept.id));
        }
        rows.push(kept);
    }
    if rows.iter().filter(|r| r.list.is_some()).count() > MAX_CUSTOM {
        return Err(format!("No more than {MAX_CUSTOM} rows of your own"));
    }
    Ok(rows)
}
