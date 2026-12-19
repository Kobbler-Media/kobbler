//! Test data more than one crate tests against. Only ever a dev-dependency.

pub mod google_keys;

pub const MOTOGP_EVENTS_2026: &str = r#"[
    {"id":"782c929d-faaf-44e2-9d6f-0fde033855be","name":"GRAND PRIX OF THE UNITED STATES",
     "sponsored_name":"Red Bull Grand Prix of The United States","additional_name":"USA",
     "short_name":"USA","circuit":{"id":"5b97","name":"Circuit Of The Americas","place":"Austin","nation":"USA"},
     "country":{"iso":"US","name":"United States of America","region_iso":""},
     "date_start":"2026-03-27","date_end":"2026-03-29","test":false,"status":"FINISHED"},
    {"id":"t1","name":"BURIRAM TEST","sponsored_name":"BURIRAM TEST","additional_name":"BURIRAM TEST",
     "circuit":{"name":"Chang International Circuit","place":"Buriram"},
     "country":{"iso":"TH","name":"Thailand"},
     "date_start":"2026-02-21","date_end":"2026-02-22","test":true},
    {"id":"th","name":"GRAND PRIX OF THAILAND","sponsored_name":"PT Grand Prix of Thailand",
     "additional_name":"THAILAND","circuit":{"name":"Chang International Circuit","place":"Buriram"},
     "country":{"iso":"TH","name":"Thailand"},
     "date_start":"2026-02-27","date_end":"2026-03-01","test":false}
]"#;

pub const WORLDSBK_ROUNDS_2026: &str =
    include_str!("../../../api/tests/fixtures/worldsbk/rounds_2026.json");
pub const WORLDSBK_SESSIONS_2026_JER: &str =
    include_str!("../../../api/tests/fixtures/worldsbk/sessions_2026_jer.json");
