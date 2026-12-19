use crate::speech::{ClipError, SampleError};
use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use kobbler_db::repositories::RepositoryError;
use kobbler_media::tts::TtsError;
use serde_json::json;
use tracing::error;

#[derive(Debug, thiserror::Error)]
pub enum VettingError {
    #[error("{0}")]
    NotFound(&'static str),
    #[error("{0}")]
    Conflict(&'static str),
    #[error("{0}")]
    BadRequest(&'static str),
    #[error("TTS is not configured")]
    NoTts,
    #[error("the engine did not return wav")]
    NotWav,
    #[error("registering the voice with the TTS service failed: {0}")]
    Register(#[from] TtsError),
    #[error(transparent)]
    Sample(#[from] SampleError),
    #[error(transparent)]
    Clip(#[from] ClipError),
    #[error(transparent)]
    Repository(#[from] RepositoryError),
    #[error(transparent)]
    Io(#[from] std::io::Error),
}

pub const PRESET_GONE: VettingError =
    VettingError::Conflict("the voice's preset is gone; pick another");

impl IntoResponse for VettingError {
    fn into_response(self) -> Response {
        let status = match self {
            VettingError::NotFound(_) => StatusCode::NOT_FOUND,
            VettingError::Conflict(_) => StatusCode::CONFLICT,
            VettingError::BadRequest(_) => StatusCode::BAD_REQUEST,
            VettingError::NoTts => StatusCode::SERVICE_UNAVAILABLE,
            VettingError::NotWav => StatusCode::BAD_GATEWAY,
            VettingError::Sample(e) => return e.into_response(),
            VettingError::Clip(e) => return e.into_response(),
            VettingError::Register(_) | VettingError::Repository(_) | VettingError::Io(_) => {
                return internal(self);
            }
        };
        fail(status, &self.to_string())
    }
}

pub fn fail(status: StatusCode, message: &str) -> Response {
    (status, Json(json!({"error": message}))).into_response()
}

pub fn internal(e: impl std::fmt::Display) -> Response {
    error!(error = %e, "book cast route failed");
    fail(StatusCode::INTERNAL_SERVER_ERROR, "book cast failed")
}
