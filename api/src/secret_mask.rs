//! A stored secret goes back to clients as this mask, never as its value. Settings forms
//! can send the mask back untouched, so a save drops it rather than storing it.

use serde_json::{Map, Value};

pub const MASK: &str = "••••••";

/// The mask in place of a set secret; an unset or blank one as it is.
pub fn masked(value: Option<&Value>) -> Option<Value> {
    match value {
        None | Some(Value::Null) => value.cloned(),
        Some(Value::String(s)) if s.is_empty() => value.cloned(),
        Some(_) => Some(Value::String(MASK.into())),
    }
}

/// Removes masks echoed back in a config update, keeping the secrets they stand for.
pub fn drop_echoed(config: &mut Map<String, Value>) {
    config.retain(|_, v| v.as_str() != Some(MASK));
}
