//! The two Plex APIs the sync talks to: the Media Server itself, which holds each person's
//! watch state behind their own token, and plex.tv, which hands those tokens out.

use serde::Deserialize;
use serde::de::DeserializeOwned;
use time::OffsetDateTime;

#[derive(Debug, thiserror::Error)]
pub enum PlexError {
    #[error("Plex refused the request ({0})")]
    Refused(reqwest::StatusCode),
    #[error("Plex request failed: {0}")]
    Http(#[from] reqwest::Error),
}

pub type Result<T> = std::result::Result<T, PlexError>;

const PRODUCT: &str = "Kobbler";
const LIBRARY_IDENTIFIER: &str = "com.plexapp.plugins.library";
const PAGE_SIZE: usize = 1000;

pub const MOVIE: u8 = 1;
pub const SHOW: u8 = 2;
pub const EPISODE: u8 = 4;

#[derive(Deserialize)]
struct Container<T> {
    #[serde(rename = "MediaContainer")]
    media_container: T,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Identity {
    machine_identifier: String,
}

#[derive(Deserialize)]
struct Sections {
    #[serde(rename = "Directory", default)]
    directory: Vec<Section>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Section {
    pub key: String,
    #[serde(rename = "type")]
    pub kind: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Page {
    #[serde(rename = "Metadata", default)]
    metadata: Vec<Item>,
    total_size: Option<usize>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub rating_key: String,
    #[serde(default)]
    pub grandparent_rating_key: Option<String>,
    #[serde(default)]
    pub parent_index: Option<i64>,
    #[serde(default)]
    pub index: Option<i64>,
    #[serde(default)]
    pub view_count: Option<u64>,
    #[serde(default)]
    pub view_offset: Option<u64>,
    #[serde(default)]
    pub last_viewed_at: Option<i64>,
    #[serde(rename = "Guid", default)]
    pub guids: Vec<Guid>,
    #[serde(rename = "Media", default)]
    pub media: Vec<Media>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Guid {
    pub id: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Media {
    #[serde(rename = "Part", default)]
    pub parts: Vec<Part>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Part {
    #[serde(default)]
    pub file: Option<String>,
}

impl Item {
    pub fn files(&self) -> impl Iterator<Item = &str> {
        self.media
            .iter()
            .flat_map(|m| &m.parts)
            .filter_map(|p| p.file.as_deref())
    }

    pub fn guids(&self) -> impl Iterator<Item = &str> {
        self.guids.iter().map(|g| g.id.as_str())
    }

    pub fn watched(&self) -> bool {
        self.view_count.unwrap_or(0) > 0
    }

    pub fn position_seconds(&self) -> Option<i32> {
        self.view_offset
            .map(|ms| i32::try_from(ms / 1000).unwrap_or(i32::MAX))
    }

    pub fn last_viewed(&self) -> Option<OffsetDateTime> {
        self.last_viewed_at
            .and_then(|s| OffsetDateTime::from_unix_timestamp(s).ok())
    }
}

#[derive(Debug, Clone, serde::Serialize, Deserialize)]
pub struct HomeUser {
    pub id: i64,
    pub uuid: String,
    pub title: String,
    #[serde(default)]
    pub admin: bool,
    #[serde(default)]
    pub protected: bool,
}

#[derive(Deserialize)]
struct HomeUsers {
    #[serde(default)]
    users: Vec<HomeUser>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Switched {
    auth_token: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Resource {
    client_identifier: String,
    #[serde(default)]
    access_token: Option<String>,
}

#[derive(Clone)]
struct Http {
    client: reqwest::Client,
    client_id: String,
}

impl Http {
    fn new(client_id: &str) -> Self {
        Self {
            client: kobbler_core::http::new_client(),
            client_id: client_id.to_string(),
        }
    }

    fn request(
        &self,
        method: reqwest::Method,
        url: String,
        params: &[(&str, &str)],
        token: Option<&str>,
    ) -> reqwest::RequestBuilder {
        let url = match reqwest::Url::parse_with_params(&url, params) {
            Ok(u) => u.to_string(),
            Err(_) => url,
        };
        let req = self
            .client
            .request(method, url)
            .header("Accept", "application/json")
            .header("X-Plex-Product", PRODUCT)
            .header("X-Plex-Client-Identifier", &self.client_id);
        match token {
            Some(t) => req.header("X-Plex-Token", t),
            None => req,
        }
    }

    async fn send(req: reqwest::RequestBuilder) -> Result<reqwest::Response> {
        let resp = req.send().await?;
        if resp.status().is_success() {
            Ok(resp)
        } else {
            Err(PlexError::Refused(resp.status()))
        }
    }

    async fn json<T: DeserializeOwned>(req: reqwest::RequestBuilder) -> Result<T> {
        Ok(Self::send(req).await?.json().await?)
    }
}

pub struct PlexServer {
    http: Http,
    base_url: String,
}

impl PlexServer {
    pub fn new(base_url: &str, client_id: &str) -> Self {
        Self {
            http: Http::new(client_id),
            base_url: base_url.trim_end_matches('/').to_string(),
        }
    }

    fn get(
        &self,
        path: &str,
        params: &[(&str, &str)],
        token: Option<&str>,
    ) -> reqwest::RequestBuilder {
        self.http.request(
            reqwest::Method::GET,
            format!("{}{path}", self.base_url),
            params,
            token,
        )
    }

    pub async fn machine_id(&self) -> Result<String> {
        let identity: Container<Identity> = Http::json(self.get("/identity", &[], None)).await?;
        Ok(identity.media_container.machine_identifier)
    }

    pub async fn sections(&self, token: &str) -> Result<Vec<Section>> {
        let sections: Container<Sections> =
            Http::json(self.get("/library/sections", &[], Some(token))).await?;
        Ok(sections.media_container.directory)
    }

    pub async fn items(&self, token: &str, section: &str, kind: u8) -> Result<Vec<Item>> {
        let mut items = Vec::new();
        loop {
            let (kind, start, size) = (
                kind.to_string(),
                items.len().to_string(),
                PAGE_SIZE.to_string(),
            );
            let req = self.get(
                &format!("/library/sections/{section}/all"),
                &[
                    ("type", &kind),
                    ("includeGuids", "1"),
                    ("X-Plex-Container-Start", &start),
                    ("X-Plex-Container-Size", &size),
                ],
                Some(token),
            );
            let page: Container<Page> = Http::json(req).await?;
            let page = page.media_container;
            let fetched = page.metadata.len();
            items.extend(page.metadata);
            let done = page.total_size.is_none_or(|total| items.len() >= total);
            if fetched == 0 || done {
                return Ok(items);
            }
        }
    }

    pub async fn scrobble(&self, token: &str, rating_key: &str) -> Result<()> {
        self.timeline_call("/:/scrobble", token, rating_key, &[])
            .await
    }

    pub async fn unscrobble(&self, token: &str, rating_key: &str) -> Result<()> {
        self.timeline_call("/:/unscrobble", token, rating_key, &[])
            .await
    }

    pub async fn set_position(&self, token: &str, rating_key: &str, seconds: i32) -> Result<()> {
        let ms = (i64::from(seconds) * 1000).to_string();
        self.timeline_call(
            "/:/progress",
            token,
            rating_key,
            &[("time", ms.as_str()), ("state", "stopped")],
        )
        .await
    }

    async fn timeline_call(
        &self,
        path: &str,
        token: &str,
        rating_key: &str,
        extra: &[(&str, &str)],
    ) -> Result<()> {
        let mut params = vec![("key", rating_key), ("identifier", LIBRARY_IDENTIFIER)];
        params.extend_from_slice(extra);
        Http::send(self.get(path, &params, Some(token)))
            .await
            .map(|_| ())
    }
}

pub struct PlexTv {
    http: Http,
    base_url: String,
}

impl PlexTv {
    pub fn new(base_url: &str, client_id: &str) -> Self {
        Self {
            http: Http::new(client_id),
            base_url: base_url.trim_end_matches('/').to_string(),
        }
    }

    pub async fn home_users(&self, admin_token: &str) -> Result<Vec<HomeUser>> {
        let req = self.http.request(
            reqwest::Method::GET,
            format!("{}/api/v2/home/users", self.base_url),
            &[],
            Some(admin_token),
        );
        Ok(Http::json::<HomeUsers>(req).await?.users)
    }

    /// The Home user's own plex.tv token. A protected profile needs its PIN.
    pub async fn switch(
        &self,
        admin_token: &str,
        user_uuid: &str,
        pin: Option<&str>,
    ) -> Result<String> {
        let params: Vec<(&str, &str)> = pin.map(|p| ("pin", p)).into_iter().collect();
        let req = self.http.request(
            reqwest::Method::POST,
            format!("{}/api/v2/home/users/{user_uuid}/switch", self.base_url),
            &params,
            Some(admin_token),
        );
        Ok(Http::json::<Switched>(req).await?.auth_token)
    }

    /// The token this user holds for one server, as plex.tv lists it among their resources.
    pub async fn server_token(&self, user_token: &str, machine_id: &str) -> Result<Option<String>> {
        let req = self.http.request(
            reqwest::Method::GET,
            format!("{}/api/v2/resources", self.base_url),
            &[("includeHttps", "1")],
            Some(user_token),
        );
        let resources: Vec<Resource> = Http::json(req).await?;
        Ok(resources
            .into_iter()
            .find(|r| r.client_identifier == machine_id)
            .and_then(|r| r.access_token))
    }
}
