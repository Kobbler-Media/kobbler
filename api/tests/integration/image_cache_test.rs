//! Artwork a browser already holds is answered with a 304, whoever serves it.

use crate::common::*;
use kobbler_db::images::{ImageType, local_image_path};
use uuid::Uuid;

const PNG: &[u8] = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR";

#[tokio::test]
async fn artwork_is_downloaded_once_until_it_changes() {
    let server = TestServer::start_api_only().await;
    let client = server.admin_client();

    for (kind, before, after) in [
        (ImageType::SeasonPoster, "admin/tv/seasons", "poster"),
        (ImageType::EpisodeStill, "admin/tv/episodes", "still"),
        (ImageType::PersonImage, "admin/people", "image"),
        (ImageType::Author, "library/authors", "image"),
    ] {
        let id = Uuid::new_v4();
        let url = format!("/api/v1/{before}/{id}/{after}");
        let path = local_image_path(&server.app_state.config.storage_root, kind, id);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, PNG).unwrap();

        let first = client.get(&url).await;
        first.assert_ok();
        assert_eq!(first.bytes(), PNG, "{url}");
        let etag = first.headers["etag"].to_str().unwrap().to_string();
        assert!(first.headers.contains_key("cache-control"), "{url}");

        for held in [etag.clone(), format!("W/{etag}")] {
            let again = client.get_with_header(&url, "If-None-Match", &held).await;
            again.assert_status(reqwest::StatusCode::NOT_MODIFIED);
            assert!(again.bytes().is_empty());
            assert_eq!(again.headers["etag"], etag);
        }

        std::fs::write(&path, [PNG, b"new"].concat()).unwrap();
        let changed = client.get_with_header(&url, "If-None-Match", &etag).await;
        changed.assert_ok();
        assert_ne!(changed.headers["etag"], etag);
    }
}
