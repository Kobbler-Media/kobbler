//! Finding the kobbler title a Plex item is. Both servers usually read the same files, so the
//! path decides; titles Plex reads from elsewhere fall back to their TMDB, IMDb or TVDB ids.

use std::collections::HashMap;

use sqlx::PgPool;
use uuid::Uuid;

use super::client::Item;
use kobbler_db::repositories::plex_sync;
use kobbler_db::repositories::plex_sync::Title;

struct EpisodeAt {
    id: Uuid,
    season: String,
    episode: String,
}

#[derive(Default)]
pub struct Catalogue {
    movie_paths: HashMap<String, Uuid>,
    movie_guids: HashMap<String, Uuid>,
    episode_paths: HashMap<String, Vec<EpisodeAt>>,
    episode_guids: HashMap<(String, String, String), Uuid>,
}

impl Catalogue {
    pub async fn load(pool: &PgPool) -> kobbler_db::repositories::Result<Self> {
        let mut c = Self::default();
        for m in plex_sync::movie_entries(pool).await? {
            if let Some(path) = m.file_path {
                c.movie_paths.entry(path).or_insert(m.id);
            }
            for guid in [guid("tmdb", m.tmdb_id), guid("imdb", m.imdb_id)]
                .into_iter()
                .flatten()
            {
                c.movie_guids.entry(guid).or_insert(m.id);
            }
        }
        for e in plex_sync::episode_entries(pool).await? {
            for show in [
                guid("tmdb", e.show_tmdb_id),
                guid("tvdb", e.show_tvdb_id),
                guid("imdb", e.show_imdb_id),
            ]
            .into_iter()
            .flatten()
            {
                c.episode_guids
                    .entry((show, e.season.clone(), e.episode.clone()))
                    .or_insert(e.id);
            }
            if let Some(path) = e.file_path {
                c.episode_paths.entry(path).or_default().push(EpisodeAt {
                    id: e.id,
                    season: e.season,
                    episode: e.episode,
                });
            }
        }
        Ok(c)
    }

    pub fn movie(&self, item: &Item) -> Option<Title> {
        item.files()
            .find_map(|f| self.movie_paths.get(f))
            .or_else(|| item.guids().find_map(|g| self.movie_guids.get(g)))
            .map(|id| Title::Movie(*id))
    }

    /// A file holding several episodes is one Plex item per episode, told apart by number.
    pub fn episode(&self, item: &Item, show_guids: &[String]) -> Option<Title> {
        let season = item.parent_index.map(|n| n.to_string());
        let episode = item.index.map(|n| n.to_string());
        let numbered = |e: &&EpisodeAt| {
            season.as_deref() == Some(e.season.as_str())
                && episode.as_deref() == Some(e.episode.as_str())
        };
        let by_path = item.files().find_map(|f| {
            let at = self.episode_paths.get(f)?;
            at.iter()
                .find(numbered)
                .or(if at.len() == 1 { at.first() } else { None })
        });
        if let Some(e) = by_path {
            return Some(Title::Episode(e.id));
        }
        let (season, episode) = (season?, episode?);
        show_guids
            .iter()
            .find_map(|g| {
                self.episode_guids
                    .get(&(g.clone(), season.clone(), episode.clone()))
            })
            .map(|id| Title::Episode(*id))
    }
}

fn guid(scheme: &str, id: Option<String>) -> Option<String> {
    id.filter(|v| !v.is_empty())
        .map(|v| format!("{scheme}://{v}"))
}
