use kobbler_db::cast_rules::seeding::plan;
use std::collections::HashMap;

use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use super::clips;
use kobbler_core::runtime_config::RuntimeConfigManager;
use kobbler_db::repositories::Result;
use kobbler_db::repositories::book_cast_pool;
use kobbler_db::repositories::book_cast_vetting as repo;
use kobbler_db::repositories::book_casts::Run;

/// Brings the cast's voices in line with its characters: a narrator, a design
/// preset for each voice a speaking part needs, and nothing for the parts that
/// no longer need one. Voices already there, picked or approved, are left alone,
/// and the clones of the presets it let go are discarded.
pub async fn seed(
    pool: &PgPool,
    runtime_config: &RuntimeConfigManager,
    storage_root: &str,
    book_id: Uuid,
    owner_id: Uuid,
) -> Result<()> {
    let mut tx = pool.begin().await?;
    let dropped = apply(&mut tx, book_id, owner_id).await?;
    tx.commit().await?;
    discard(runtime_config, storage_root, owner_id, dropped).await;
    Ok(())
}

/// [`seed`] as the voice pass's last write: false, and nothing seeded, when the
/// run no longer holds the cast.
pub async fn seed_run(
    pool: &PgPool,
    runtime_config: &RuntimeConfigManager,
    storage_root: &str,
    run: &Run,
    owner_id: Uuid,
) -> Result<bool> {
    let mut tx = pool.begin().await?;
    if !run.hold(&mut tx).await? {
        return Ok(false);
    }
    let dropped = apply(&mut tx, run.book_id, owner_id).await?;
    tx.commit().await?;
    discard(runtime_config, storage_root, owner_id, dropped).await;
    Ok(true)
}

async fn discard(
    runtime_config: &RuntimeConfigManager,
    storage_root: &str,
    owner_id: Uuid,
    dropped: Vec<Uuid>,
) {
    for preset_id in dropped {
        clips::discard(storage_root, runtime_config, owner_id, preset_id).await;
    }
}

async fn apply(tx: &mut PgConnection, book_id: Uuid, owner_id: Uuid) -> Result<Vec<Uuid>> {
    repo::ensure_narrator(&mut *tx, book_id).await?;
    let characters = repo::characters(&mut *tx, book_id).await?;
    let voices = repo::voices(&mut *tx, book_id).await?;
    let off = book_cast_pool::pool_off(&mut *tx, book_id).await?;
    let plan = plan(&characters, &voices, &off);
    for (character_id, from_chapter) in &plan.drop {
        repo::delete_voice(&mut *tx, *character_id, *from_chapter).await?;
    }
    // Before creating: a voice let go for redesign leaves its preset holding
    // the name the new design takes.
    let dropped = repo::delete_unused_cast_presets(&mut *tx, book_id).await?;
    let mut pools: HashMap<String, Uuid> = HashMap::new();
    for want in &plan.create {
        let preset_id = match pools.get(&want.preset_name) {
            Some(id) if want.pooled => *id,
            _ => {
                let existing = if want.pooled {
                    repo::cast_preset_named(&mut *tx, book_id, &want.preset_name).await?
                } else {
                    None
                };
                let id = match existing {
                    Some(id) => id,
                    None => {
                        repo::create_cast_preset(
                            &mut *tx,
                            owner_id,
                            book_id,
                            &want.preset_name,
                            &want.description,
                        )
                        .await?
                    }
                };
                if want.pooled {
                    pools.insert(want.preset_name.clone(), id);
                }
                id
            }
        };
        repo::insert_voice(&mut *tx, want.character_id, want.from_chapter, preset_id).await?;
    }
    Ok(dropped)
}
