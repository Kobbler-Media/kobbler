use axum::body::Body;
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use bytes::Bytes;
use futures::StreamExt;
use kobbler_core::async_file::AsyncFile;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncSeekExt};
use tokio_util::io::ReaderStream;
use tracing::error;

/// Read size for a file sent as a response body. ReaderStream's default is 4 KiB, and on the
/// CIFS-mounted media library 4 KiB reads measured 10 MB/s against 102 MB/s at this size.
pub const FILE_CHUNK: usize = 1 << 20;

/// The most one read of a Linux pipe returns, so a bigger buffer would only sit empty.
pub const PIPE_CHUNK: usize = 64 * 1024;

pub fn file_stream<R: AsyncRead>(reader: R) -> ReaderStream<R> {
    ReaderStream::with_capacity(reader, FILE_CHUNK)
}

pub fn pipe_stream<R: AsyncRead>(reader: R) -> ReaderStream<R> {
    ReaderStream::with_capacity(reader, PIPE_CHUNK)
}

/// An inclusive byte range already clamped to the file it addresses.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ByteRange {
    pub start: u64,
    pub end: u64,
}

impl ByteRange {
    pub fn length(&self) -> u64 {
        self.end - self.start + 1
    }

    pub fn content_range(&self, file_size: u64) -> String {
        format!("bytes {}-{}/{}", self.start, self.end, file_size)
    }
}

/// What a `Range` header asks of a file.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RangeRequest {
    /// No header, or one that cannot be parsed, which RFC 9110 §14.2 says to ignore.
    Whole,
    Part(ByteRange),
    /// A range wholly past the end of the file: a 416, never the whole file in its place.
    Unsatisfiable,
}

impl RangeRequest {
    pub fn part(self) -> Option<ByteRange> {
        match self {
            RangeRequest::Part(r) => Some(r),
            _ => None,
        }
    }
}

/// The `Range` header of a request for a file of `file_size` bytes.
pub fn requested_range(headers: &HeaderMap, file_size: u64) -> RangeRequest {
    headers
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
        .map_or(RangeRequest::Whole, |v| parse_byte_range(v, file_size))
}

/// Parse a single-range `Range` header value against a file of `file_size` bytes.
pub fn parse_byte_range(header_val: &str, file_size: u64) -> RangeRequest {
    parse_range(header_val, file_size).unwrap_or(RangeRequest::Whole)
}

fn parse_range(header_val: &str, file_size: u64) -> Option<RangeRequest> {
    // `filesize` on a debrid session is zero until the resolve reports one, so an empty
    // file is one of unknown size: served whole, and every branch below indexes its last byte.
    if file_size == 0 {
        return None;
    }
    let range = header_val.strip_prefix("bytes=")?;
    let (start_str, end_str) = range.split_once('-')?;

    if start_str.is_empty() {
        let suffix: u64 = end_str.parse().ok()?;
        if suffix == 0 {
            return Some(RangeRequest::Unsatisfiable);
        }
        return Some(RangeRequest::Part(ByteRange {
            start: file_size.saturating_sub(suffix),
            end: file_size - 1,
        }));
    }
    let start: u64 = start_str.parse().ok()?;
    let end = if end_str.is_empty() {
        u64::MAX
    } else {
        end_str.parse().ok()?
    };
    if start > end {
        return None;
    }
    Some(if start >= file_size {
        RangeRequest::Unsatisfiable
    } else {
        RangeRequest::Part(ByteRange {
            start,
            end: end.min(file_size - 1),
        })
    })
}

/// RFC 9110 §15.5.17: the answer to a range past the end, naming the file's length.
pub fn not_satisfiable(file_size: u64) -> Response {
    Response::builder()
        .status(StatusCode::RANGE_NOT_SATISFIABLE)
        .header(header::CONTENT_RANGE, format!("bytes */{file_size}"))
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_LENGTH, "0")
        .body(Body::empty())
        .unwrap()
}

/// First byte offset of a `bytes 123-456/789` response.
pub fn content_range_start(value: &str) -> Option<u64> {
    value
        .trim()
        .strip_prefix("bytes ")?
        .split('-')
        .next()?
        .trim()
        .parse()
        .ok()
}

/// A whole-file response, or the single range a `Range` header asks for: a malformed one
/// gets the whole file, and one past the end a 416.
pub async fn file_response(
    file: AsyncFile,
    file_size: u64,
    content_type: &str,
    headers: &HeaderMap,
) -> Response {
    let whole = Part::File {
        file,
        offset: 0,
        len: file_size,
    };
    spliced_response(vec![whole], content_type, headers).await
}

pub enum Part {
    Bytes(Bytes),
    File {
        file: AsyncFile,
        offset: u64,
        len: u64,
    },
}

impl Part {
    fn len(&self) -> u64 {
        match self {
            Part::Bytes(b) => b.len() as u64,
            Part::File { len, .. } => *len,
        }
    }
}

/// [`file_response`] over a body that is the parts laid end to end.
pub async fn spliced_response(
    parts: Vec<Part>,
    content_type: &str,
    headers: &HeaderMap,
) -> Response {
    let total: u64 = parts.iter().map(Part::len).sum();
    let range = match requested_range(headers, total) {
        RangeRequest::Unsatisfiable => return not_satisfiable(total),
        requested => requested.part(),
    };
    let (start, length) = range.map_or((0, total), |r| (r.start, r.length()));

    let mut pieces = Vec::new();
    let mut at = 0u64;
    for part in parts {
        let len = part.len();
        let (from, to) = (start.max(at), (start + length).min(at + len));
        if from < to {
            match piece(part, from - at, to - from).await {
                Ok(p) => pieces.push(p),
                Err(e) => {
                    error!(error = %e, "failed to seek in file");
                    return (StatusCode::INTERNAL_SERVER_ERROR, "seek error").into_response();
                }
            }
        }
        at += len;
    }
    let body = Body::from_stream(futures::stream::iter(pieces).flatten());

    let builder = Response::builder()
        .header(header::CONTENT_TYPE, content_type)
        .header(header::CONTENT_LENGTH, length.to_string())
        .header(header::ACCEPT_RANGES, "bytes");
    match range {
        Some(r) => builder
            .status(StatusCode::PARTIAL_CONTENT)
            .header(header::CONTENT_RANGE, r.content_range(total)),
        None => builder.status(StatusCode::OK),
    }
    .body(body)
    .unwrap()
}

type Piece = futures::stream::BoxStream<'static, std::io::Result<Bytes>>;

async fn piece(part: Part, skip: u64, take: u64) -> std::io::Result<Piece> {
    Ok(match part {
        Part::Bytes(b) => {
            let slice = b.slice(skip as usize..(skip + take) as usize);
            futures::stream::once(async move { Ok(slice) }).boxed()
        }
        Part::File {
            mut file, offset, ..
        } => {
            file.seek(std::io::SeekFrom::Start(offset + skip)).await?;
            file_stream(file.take(take)).boxed()
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `filesize` on a debrid session row is zero until the resolve has reported one —
    /// and a suffix range then underflowed `file_size - 1`.
    #[test]
    fn a_zero_length_file_is_served_whole() {
        for header in ["bytes=0-", "bytes=-500", "bytes=0-99", "bytes=10-20"] {
            assert_eq!(
                parse_byte_range(header, 0),
                RangeRequest::Whole,
                "{header} against an empty file"
            );
        }
    }

    #[test]
    fn ordinary_ranges_parse() {
        let part = |start, end| RangeRequest::Part(ByteRange { start, end });
        let cases = [
            ("bytes=0-99", part(0, 99)),
            ("bytes=500-", part(500, 999)),
            ("bytes=-100", part(900, 999)),
            ("bytes=900-99999", part(900, 999)),
            ("bytes=999-", part(999, 999)),
            ("bytes=1000-", RangeRequest::Unsatisfiable),
            ("bytes=1886999668-", RangeRequest::Unsatisfiable),
            ("bytes=1000-2000", RangeRequest::Unsatisfiable),
            ("bytes=-0", RangeRequest::Unsatisfiable),
            ("bytes=20-10", RangeRequest::Whole),
            ("bytes=x-", RangeRequest::Whole),
            ("nonsense", RangeRequest::Whole),
        ];
        for (header, want) in cases {
            assert_eq!(parse_byte_range(header, 1000), want, "{header}");
        }
    }

    #[test]
    fn content_range_start_reads_the_first_offset() {
        assert_eq!(content_range_start("bytes 123-456/789"), Some(123));
        assert_eq!(content_range_start("bytes */789"), None);
    }
}
