//! Gives a file that came back at its old path to its title again, and calls off the search
//! for a replacement.

use tracing::{info, warn};
use uuid::Uuid;

use crate::media_root_resolve::{ResolveContext, link_file_to_entity};
use crate::wanted::{episode_sync, movie_sync};
use kobbler_db::repositories::media_roots::MediaRootRow;
use kobbler_db::repositories::{Result, media_root_files, media_root_returned};

pub async fn relink(ctx: &ResolveContext<'_>, root: &MediaRootRow) -> Result<()> {
    let restored = media_root_returned::restore_available(ctx.pool, root.id).await?;
    if restored > 0 {
        info!(root = %root.path, restored, "Files that were missing are back");
    }
    for id in media_root_returned::list_unlinked(ctx.pool, root.id).await? {
        relink_file(ctx, root, id).await?;
    }
    Ok(())
}

async fn relink_file(ctx: &ResolveContext<'_>, root: &MediaRootRow, id: Uuid) -> Result<()> {
    let Some(file) = media_root_files::get_by_id(ctx.pool, id).await? else {
        return Ok(());
    };
    let (Some(kind), Some(entity)) = (file.entity_type.as_deref(), file.entity_id) else {
        return Ok(());
    };
    if !tokio::fs::try_exists(&file.file_path)
        .await
        .unwrap_or(false)
    {
        return Ok(());
    }
    if let Err(e) = link_file_to_entity(ctx, root, &file, id, kind, entity).await {
        warn!(path = %file.file_path, error = %e, "Failed to link a returned file");
        return Ok(());
    }
    info!(path = %file.file_path, "Linked a returned file to its title");
    match kind {
        "movie" => movie_sync::on_file_returned(ctx.pool, ctx.nats, entity).await,
        _ => episode_sync::on_file_returned(ctx.pool, ctx.nats, entity).await,
    }
}
