//! Names found in running text: whole words only, in any case.

pub fn mentions(text: &str, name: &str) -> bool {
    let needle = name.trim().to_lowercase();
    if needle.is_empty() {
        return false;
    }
    let hay = text.to_lowercase();
    hay.match_indices(&needle).any(|(i, _)| {
        let before = hay[..i].chars().next_back();
        let after = hay[i + needle.len()..].chars().next();
        !before.is_some_and(char::is_alphanumeric) && !after.is_some_and(char::is_alphanumeric)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn whole_words_in_any_case() {
        let cases = [
            ("replied Elizabeth, smiling", "elizabeth", true),
            ("Anne came in", "Ann", false),
            ("said Mr. Darcy.", "Mr. Darcy", true),
            ("the housekeeper's room", "housekeeper", true),
            ("housekeepers", "housekeeper", false),
            ("anything", " ", false),
        ];
        for (text, name, found) in cases {
            assert_eq!(mentions(text, name), found, "{name} in {text}");
        }
    }
}
