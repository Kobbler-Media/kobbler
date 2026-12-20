//! Lets a browser keep artwork it already has instead of downloading it again.

use axum::body::{Body, Bytes, HttpBody, to_bytes};
use axum::extract::Request;
use axum::http::header::{CACHE_CONTROL, CONTENT_TYPE, ETAG, IF_NONE_MATCH};
use axum::http::{HeaderMap, HeaderValue, Method, StatusCode};
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};
use sha2::{Digest, Sha256};

const LARGEST_HASHED: u64 = 16 * 1024 * 1024;

/// Gives every image that has no `ETag` one made from its bytes, and answers 304 to a
/// browser that holds it. Images sent without a caching policy are revalidated each time:
/// a replaced book cover keeps its address, so a lifetime would show the old one.
pub async fn revalidate_images(request: Request, next: Next) -> Response {
    let held =
        (request.method() == Method::GET).then(|| request.headers().get(IF_NONE_MATCH).cloned());
    let response = next.run(request).await;
    let Some(held) = held else { return response };
    if !wants_etag(&response) {
        return response;
    }

    let (mut parts, body) = response.into_parts();
    let Ok(bytes) = to_bytes(body, LARGEST_HASHED as usize).await else {
        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
    };
    let etag = etag_of(&bytes);
    let unchanged = held.is_some_and(|held| names(&held, &etag));
    parts.headers.insert(ETAG, etag);
    parts
        .headers
        .entry(CACHE_CONTROL)
        .or_insert(HeaderValue::from_static("private, no-cache"));
    if unchanged {
        return (StatusCode::NOT_MODIFIED, caching_only(&parts.headers)).into_response();
    }
    Response::from_parts(parts, Body::from(bytes))
}

fn wants_etag(response: &Response) -> bool {
    let is_image = response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value.starts_with("image/"));
    is_image
        && response.status() == StatusCode::OK
        && !response.headers().contains_key(ETAG)
        && response
            .body()
            .size_hint()
            .exact()
            .is_some_and(|size| size <= LARGEST_HASHED)
}

fn etag_of(bytes: &Bytes) -> HeaderValue {
    let digest = hex::encode(&Sha256::digest(bytes)[..16]);
    HeaderValue::from_str(&format!("\"{digest}\"")).expect("hex is a valid header value")
}

/// Proxies that compress weaken the tag to `W/"…"`, which still names the same image.
fn names(held: &HeaderValue, etag: &HeaderValue) -> bool {
    held.to_str().is_ok_and(|held| {
        held.split(',')
            .map(|tag| tag.trim().trim_start_matches("W/"))
            .any(|tag| tag == "*" || tag.as_bytes() == etag.as_bytes())
    })
}

fn caching_only(headers: &HeaderMap) -> HeaderMap {
    [ETAG, CACHE_CONTROL]
        .into_iter()
        .filter_map(|name| headers.get(&name).cloned().map(|value| (name, value)))
        .collect()
}
