//! Kobload searches each indexer by whichever external ids it accepts, and maps
//! scene numbering through the absolute number, so every path that wants a
//! library episode sends all of the show's ids and the episode's absolute number.

use crate::common::library_want_rig::{library_show, library_want_rig, show_identifiers};
use serde_json::json;

#[tokio::test]
async fn library_show_wants_carry_every_id_and_the_absolute_number() {
    let rig = library_want_rig().await;
    let (show, season, episode) = library_show(&rig.server.pool).await;
    for (entry, want) in rig.show_wants(show, season, episode).await {
        assert_eq!(want["identifiers"], show_identifiers(), "{entry}: {want}");
        let absolute = match want.get("episodes_needed") {
            Some(needed) => &needed[0]["absolute"],
            None => &want["absolute"],
        };
        assert_eq!(absolute, &json!(1), "{entry}: {want}");
    }
}
