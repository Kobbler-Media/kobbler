use rand::distr::{Alphanumeric, SampleString};

use kobbler_core::auth;
use kobbler_db::db::DbPool;
use kobbler_db::repositories;

pub enum Bootstrapped {
    AlreadySetUp,
    Created,
    CreatedWithGenerated(String),
}

/// Creates the first admin when the database has no users. `password` comes from
/// `ADMIN_PASSWORD` so an installer can set it; without one a random password is generated
/// and handed back for the log, the only place it ever appears.
pub async fn bootstrap_admin(
    pool: &DbPool,
    email: &str,
    password: Option<&str>,
) -> Result<Bootstrapped, Box<dyn std::error::Error>> {
    if repositories::users::any_exist(pool).await? {
        return Ok(Bootstrapped::AlreadySetUp);
    }

    let chosen = password.map(str::trim).filter(|p| !p.is_empty());
    let generated = chosen
        .is_none()
        .then(|| Alphanumeric.sample_string(&mut rand::rng(), 24));
    let password = chosen.or(generated.as_deref()).unwrap_or_default();

    let password_hash =
        auth::hash_password(password).map_err(|e| format!("password hashing failed: {e}"))?;
    repositories::users::create(pool, email, &password_hash, "admin").await?;

    Ok(match generated {
        Some(p) => Bootstrapped::CreatedWithGenerated(p),
        None => Bootstrapped::Created,
    })
}
