//! The title editor's "Fill from sources" for cast and crew. The client sends the credits
//! of a provider record it already fetched; people are matched again by that provider's
//! ids, so taking credits twice never doubles anyone up.

use std::collections::HashSet;

use axum::Json;
use axum::extract::{Path, State};
use axum::response::IntoResponse;
use serde::Deserialize;
use serde_json::json;
use uuid::Uuid;

use kobbler_app::request_auth::AuthUser;
use kobbler_app::state::AppState;
use kobbler_catalog::movies::AppError;
use kobbler_db::repositories::{movies, people, tv_shows};
use kobbler_metadata::video_metadata::types::{CastMember, CrewMember};

const MAX_CREDITS: usize = 2000;

#[derive(Debug, Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum ImportMode {
    Replace,
    /// Keeps everyone credited now and adds the people the provider lists.
    Combine,
}

#[derive(Debug, Deserialize)]
pub struct CreditsImport {
    provider: String,
    mode: ImportMode,
    #[serde(default)]
    cast: Vec<CastMember>,
    #[serde(default)]
    crew: Vec<CrewMember>,
}

#[derive(Debug, Clone, PartialEq)]
struct Role {
    person_id: Uuid,
    character: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
struct Job {
    person_id: Uuid,
    department: String,
    job: String,
}

fn validate(body: &CreditsImport) -> Result<&str, AppError> {
    let provider = body.provider.trim();
    if provider.is_empty()
        || !provider
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_')
    {
        return Err(AppError::BadRequest(
            "provider must name a metadata provider".into(),
        ));
    }
    if body.cast.len() + body.crew.len() > MAX_CREDITS {
        return Err(AppError::BadRequest(format!(
            "Too many credits in one request (limit {MAX_CREDITS})"
        )));
    }
    Ok(provider)
}

/// People the provider gives no id for can't be matched again later, so they are left out.
async fn incoming(
    state: &AppState,
    provider: &str,
    body: &CreditsImport,
) -> Result<(Vec<Role>, Vec<Job>), AppError> {
    let mut cast = Vec::new();
    for m in &body.cast {
        let Some(ext) = m.external_id.as_deref() else {
            continue;
        };
        let person_id = people::upsert_credited(
            &state.pool,
            provider,
            ext,
            &m.name,
            m.profile_url.as_deref(),
        )
        .await
        .map_err(|e| AppError::Internal(format!("Failed to save person: {e}")))?;
        cast.push(Role {
            person_id,
            character: m.character.clone(),
        });
    }
    let mut crew = Vec::new();
    for m in &body.crew {
        let Some(ext) = m.external_id.as_deref() else {
            continue;
        };
        let person_id = people::upsert_credited(
            &state.pool,
            provider,
            ext,
            &m.name,
            m.profile_url.as_deref(),
        )
        .await
        .map_err(|e| AppError::Internal(format!("Failed to save person: {e}")))?;
        crew.push(Job {
            person_id,
            department: m.department.clone(),
            job: m.job.clone(),
        });
    }
    Ok((cast, crew))
}

/// The credits after an import: what was there (when combining) then the newcomers, each
/// person in the cast once and each crew job once.
fn merged(
    mode: ImportMode,
    had: (Vec<Role>, Vec<Job>),
    new: (Vec<Role>, Vec<Job>),
) -> (Vec<Role>, Vec<Job>) {
    let (mut cast, mut crew) = match mode {
        ImportMode::Combine => had,
        ImportMode::Replace => (Vec::new(), Vec::new()),
    };
    let mut people: HashSet<Uuid> = cast.iter().map(|r| r.person_id).collect();
    cast.extend(new.0.into_iter().filter(|r| people.insert(r.person_id)));
    let mut jobs: HashSet<Job> = crew.iter().cloned().collect();
    crew.extend(new.1.into_iter().filter(|j| jobs.insert(j.clone())));
    (cast, crew)
}

/// POST /api/v1/admin/movies/{id}/credits/import
pub async fn import_movie_credits(
    State(state): State<AppState>,
    _auth: AuthUser,
    Path(id): Path<Uuid>,
    Json(body): Json<CreditsImport>,
) -> Result<impl IntoResponse, AppError> {
    let provider = validate(&body)?;
    let movie = movies::get_with_details(&state.pool, id)
        .await
        .map_err(|e| AppError::Internal(format!("Failed to get movie: {e}")))?
        .ok_or_else(|| AppError::NotFound("Movie not found".into()))?;
    let had = (
        movie
            .cast
            .iter()
            .map(|c| Role {
                person_id: c.person_id,
                character: c.character_name.clone(),
            })
            .collect(),
        movie
            .crew
            .iter()
            .map(|c| Job {
                person_id: c.person_id,
                department: c.department.clone(),
                job: c.job.clone(),
            })
            .collect(),
    );
    let (cast, crew) = merged(body.mode, had, incoming(&state, provider, &body).await?);
    let counts = json!({ "cast": cast.len(), "crew": crew.len() });

    movies::replace_cast(
        &state.pool,
        id,
        cast.into_iter()
            .enumerate()
            .map(|(i, r)| movies::CastInput {
                person_id: r.person_id,
                character_name: r.character,
                cast_order: Some(i as i32),
            })
            .collect(),
    )
    .await
    .map_err(|e| AppError::Internal(format!("Failed to replace cast: {e}")))?;
    movies::replace_crew(
        &state.pool,
        id,
        crew.into_iter()
            .map(|j| movies::CrewInput {
                person_id: j.person_id,
                department: j.department,
                job: j.job,
            })
            .collect(),
    )
    .await
    .map_err(|e| AppError::Internal(format!("Failed to replace crew: {e}")))?;
    Ok(Json(counts))
}

/// POST /api/v1/admin/tv/shows/{id}/credits/import
pub async fn import_show_credits(
    State(state): State<AppState>,
    _auth: AuthUser,
    Path(id): Path<Uuid>,
    Json(body): Json<CreditsImport>,
) -> Result<impl IntoResponse, AppError> {
    let provider = validate(&body)?;
    let show = tv_shows::get_with_details(&state.pool, id)
        .await
        .map_err(|e| AppError::Internal(format!("Failed to get show: {e}")))?
        .ok_or_else(|| AppError::NotFound("Show not found".into()))?;
    let had = (
        show.cast
            .iter()
            .map(|c| Role {
                person_id: c.person_id,
                character: c.character_name.clone(),
            })
            .collect(),
        show.crew
            .iter()
            .map(|c| Job {
                person_id: c.person_id,
                department: c.department.clone(),
                job: c.job.clone(),
            })
            .collect(),
    );
    let (cast, crew) = merged(body.mode, had, incoming(&state, provider, &body).await?);
    let counts = json!({ "cast": cast.len(), "crew": crew.len() });

    tv_shows::replace_cast(
        &state.pool,
        id,
        cast.into_iter()
            .enumerate()
            .map(|(i, r)| tv_shows::CastInput {
                person_id: r.person_id,
                character_name: r.character,
                cast_order: Some(i as i32),
            })
            .collect(),
    )
    .await
    .map_err(|e| AppError::Internal(format!("Failed to replace cast: {e}")))?;
    tv_shows::replace_crew(
        &state.pool,
        id,
        crew.into_iter()
            .map(|j| tv_shows::CrewInput {
                person_id: j.person_id,
                department: j.department,
                job: j.job,
            })
            .collect(),
    )
    .await
    .map_err(|e| AppError::Internal(format!("Failed to replace crew: {e}")))?;
    Ok(Json(counts))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn role(n: u128, c: &str) -> Role {
        Role {
            person_id: Uuid::from_u128(n),
            character: Some(c.into()),
        }
    }
    fn job(n: u128, j: &str) -> Job {
        Job {
            person_id: Uuid::from_u128(n),
            department: "Writing".into(),
            job: j.into(),
        }
    }

    #[test]
    fn combining_appends_newcomers_once() {
        let had = (vec![role(1, "Cousin")], vec![job(9, "Creator")]);
        let new = (
            vec![role(2, "Carmy"), role(1, "Other"), role(2, "Again")],
            vec![job(9, "Creator"), job(9, "Writer")],
        );
        let (cast, crew) = merged(ImportMode::Combine, had, new);
        assert_eq!(cast, vec![role(1, "Cousin"), role(2, "Carmy")]);
        assert_eq!(crew, vec![job(9, "Creator"), job(9, "Writer")]);
    }

    #[test]
    fn replacing_drops_what_was_there() {
        let had = (vec![role(1, "Cousin")], vec![job(9, "Creator")]);
        let (cast, crew) = merged(ImportMode::Replace, had, (vec![role(2, "Carmy")], vec![]));
        assert_eq!(cast, vec![role(2, "Carmy")]);
        assert!(crew.is_empty());
    }
}
