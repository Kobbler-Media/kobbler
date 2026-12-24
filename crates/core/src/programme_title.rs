//! How a programme's title is compared: by its words, ignoring case and punctuation.
//! The clients star guide cells by the same rule.

/// Lowercase words separated by single spaces. "&" reads as "and"; an apostrophe or a dot
/// inside a word disappears, so "Bob's" is "bobs" and "S.W.A.T." is "swat".
pub fn words(title: &str) -> String {
    let mut out = String::with_capacity(title.len());
    let mut gap = false;
    for c in title.chars() {
        match c {
            '\'' | '’' | '`' | '.' => {}
            '&' => {
                if !out.is_empty() {
                    out.push(' ');
                }
                out.push_str("and");
                gap = true;
            }
            c if c.is_alphanumeric() => {
                if gap && !out.is_empty() {
                    out.push(' ');
                }
                gap = false;
                out.extend(c.to_lowercase());
            }
            _ => gap = true,
        }
    }
    out
}

/// One key per title however it is spaced: "Spider-Man" and "Spiderman" are the same show.
pub fn key(title: &str) -> String {
    words(title).replace(' ', "")
}

pub fn same_title(a: &str, b: &str) -> bool {
    let a = key(a);
    !a.is_empty() && a == key(b)
}

pub fn contains_words(title: &str, term: &str) -> bool {
    let term = words(term);
    !term.is_empty() && format!(" {} ", words(title)).contains(&format!(" {term} "))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn titles_match_across_case_and_punctuation() {
        for (a, b) in [
            ("Law & Order", "LAW AND ORDER"),
            ("S.W.A.T.", "SWAT"),
            ("Bob's Burgers", "BOB’S BURGERS"),
            ("Spider-Man", "Spiderman"),
            ("NCIS: Los Angeles", "NCIS LOS ANGELES"),
        ] {
            assert!(same_title(a, b), "{a} / {b}");
        }
        assert!(!same_title("NCIS", "NCIS: Sydney"));
        assert!(!same_title("", "..."));
    }

    #[test]
    fn a_word_matches_whole_words_only() {
        for (title, term, want) in [
            ("Live MotoGP: Qatar", "motogp", true),
            ("MotoGP™ Highlights", "motogp", true),
            ("New York Knicks vs Utah Jazz", "Utah Jazz", true),
            ("Motogpish", "motogp", false),
            ("Scatter", "cat", false),
            ("Anything", "  ", false),
        ] {
            assert_eq!(contains_words(title, term), want, "{term} in {title}");
        }
    }
}
