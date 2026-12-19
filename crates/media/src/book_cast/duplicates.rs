//! Characters that look like one person under two names, for the admin to
//! merge or wave off. Two who talk to each other are never one person.

use std::collections::HashSet;

use serde::Serialize;
use serde_json::Value;
use uuid::Uuid;

use super::words::mentions;
use kobbler_db::cast_rules::carry::same_name;
use kobbler_db::cast_rules::seeding::pool_bucket;
use kobbler_db::repositories::book_cast_vetting::VettingCharacter;
use kobbler_db::repositories::book_casts::CastLine;

#[derive(Debug, Serialize, PartialEq, Eq, Hash)]
pub struct Duplicate {
    pub from: Uuid,
    pub into: Uuid,
    pub reason: String,
}

/// Short forms and the full first names they stand for.
const NICKNAMES: &[(&str, &[&str])] = &[
    ("lizzy", &["elizabeth"]),
    ("liz", &["elizabeth"]),
    ("lizzie", &["elizabeth"]),
    ("eliza", &["elizabeth"]),
    ("beth", &["elizabeth"]),
    ("betsy", &["elizabeth"]),
    ("betty", &["elizabeth"]),
    ("kate", &["catherine", "katherine"]),
    ("kitty", &["catherine", "katherine"]),
    ("katie", &["catherine", "katherine"]),
    ("cathy", &["catherine"]),
    ("jim", &["james"]),
    ("jimmy", &["james"]),
    ("jamie", &["james"]),
    ("bill", &["william"]),
    ("will", &["william"]),
    ("billy", &["william"]),
    ("willy", &["william"]),
    ("bob", &["robert"]),
    ("rob", &["robert"]),
    ("bobby", &["robert"]),
    ("robbie", &["robert"]),
    ("tom", &["thomas"]),
    ("tommy", &["thomas"]),
    ("dick", &["richard"]),
    ("rick", &["richard"]),
    ("richie", &["richard"]),
    ("meg", &["margaret"]),
    ("peggy", &["margaret"]),
    ("maggie", &["margaret"]),
    ("jenny", &["jennifer", "jane"]),
    ("jen", &["jennifer"]),
    ("charlie", &["charles", "charlotte"]),
    ("lottie", &["charlotte"]),
    ("fred", &["frederick"]),
    ("freddie", &["frederick"]),
    ("freddy", &["frederick"]),
    ("harry", &["henry", "harold"]),
    ("hal", &["henry", "harold"]),
    ("ned", &["edward"]),
    ("ted", &["edward", "theodore"]),
    ("teddy", &["edward", "theodore"]),
    ("ed", &["edward", "edmund"]),
    ("eddie", &["edward"]),
    ("sam", &["samuel", "samantha"]),
    ("sammy", &["samuel"]),
    ("alex", &["alexander", "alexandra"]),
    ("sandy", &["alexander", "alexandra"]),
    ("andy", &["andrew"]),
    ("tony", &["anthony"]),
    ("mike", &["michael"]),
    ("nick", &["nicholas"]),
    ("dan", &["daniel"]),
    ("danny", &["daniel"]),
    ("joe", &["joseph"]),
    ("ben", &["benjamin"]),
    ("matt", &["matthew"]),
    ("chris", &["christopher", "christine"]),
    ("pat", &["patrick", "patricia"]),
    ("sue", &["susan"]),
    ("susie", &["susan"]),
    ("polly", &["mary"]),
    ("molly", &["mary"]),
    ("annie", &["anne", "ann"]),
    ("nan", &["anne", "ann"]),
    ("abby", &["abigail"]),
    ("becky", &["rebecca"]),
    ("vicky", &["victoria"]),
    ("fanny", &["frances"]),
    ("frank", &["francis"]),
    ("geoff", &["geoffrey"]),
    ("georgie", &["george", "georgiana"]),
];

const TITLES: &[(&str, Option<&str>)] = &[
    ("mr", Some("male")),
    ("sir", Some("male")),
    ("lord", Some("male")),
    ("mrs", Some("female")),
    ("miss", Some("female")),
    ("ms", Some("female")),
    ("lady", Some("female")),
    ("dr", None),
];

const ARTICLES: &[&str] = &["the", "a", "an"];
const PREPOSITIONS: &[&str] = &["at", "of", "in", "from", "on", "with", "by", "to", "for"];

fn words(name: &str) -> Vec<String> {
    name.split_whitespace()
        .map(|w| {
            w.trim_matches(|c: char| !c.is_alphanumeric())
                .to_lowercase()
        })
        .filter(|w| !w.is_empty())
        .collect()
}

fn title(word: &str) -> Option<Option<&'static str>> {
    TITLES.iter().find(|(t, _)| *t == word).map(|(_, g)| *g)
}

fn names(c: &VettingCharacter) -> impl Iterator<Item = &str> {
    std::iter::once(c.name.as_str()).chain(c.aliases.iter().map(String::as_str))
}

fn also_named(alt: &VettingCharacter, main: &VettingCharacter) -> bool {
    names(main).any(|n| same_name(&alt.name, n))
}

/// "Lizzy" for "Elizabeth", "Lizzy Bennet" for "Elizabeth Bennet".
fn short_form(alt: &VettingCharacter, main: &VettingCharacter) -> bool {
    let (alt, main) = (words(&alt.name), words(&main.name));
    let main: Vec<&String> = main.iter().skip_while(|w| title(w).is_some()).collect();
    let (Some(nick), Some(full)) = (alt.first(), main.first()) else {
        return false;
    };
    let rest_fits = alt.len() == 1 || alt[1..].iter().eq(main[1..].iter().copied());
    rest_fits
        && NICKNAMES
            .iter()
            .any(|(n, fulls)| n == nick && fulls.contains(&full.as_str()))
}

/// "Miss Bingley" for the only Bingley a woman could be.
fn only_title(alt: &VettingCharacter, main: &VettingCharacter, all: &[&VettingCharacter]) -> bool {
    let w = words(&alt.name);
    let [t, surname] = w.as_slice() else {
        return false;
    };
    let Some(gender) = title(t) else {
        return false;
    };
    let shares = |c: &VettingCharacter| words(&c.name).last() == Some(surname);
    let mut sharing = all.iter().filter(|c| c.id != alt.id && shares(c));
    let only = matches!((sharing.next(), sharing.next()), (Some(c), None) if c.id == main.id);
    let fits = match (gender, pool_bucket(&main.bible).0) {
        (Some(g), known @ ("female" | "male")) => g == known,
        _ => true,
    };
    only && fits
}

/// The noun a walk-on's name turns on: "gardener" in "the old gardener at Pemberley".
fn head_noun(name: &str) -> Option<String> {
    let w = words(name);
    let (article, rest) = w.split_first()?;
    if !ARTICLES.contains(&article.as_str()) {
        return None;
    }
    let before = rest
        .iter()
        .take_while(|w| !PREPOSITIONS.contains(&w.as_str()));
    before.last().filter(|n| n.chars().count() > 2).cloned()
}

fn texts(v: &Value, out: &mut Vec<String>) {
    match v {
        Value::String(s) => out.push(s.clone()),
        Value::Array(items) => items.iter().for_each(|i| texts(i, out)),
        Value::Object(fields) => fields.values().for_each(|f| texts(f, out)),
        _ => {}
    }
}

fn described(alt: &VettingCharacter, main: &VettingCharacter) -> Option<String> {
    let noun = head_noun(&alt.name)?;
    let mut said = Vec::new();
    texts(&main.bible, &mut said);
    said.iter().any(|t| mentions(t, &noun)).then_some(noun)
}

/// Why `alt` looks like another name for `main`, if it does.
fn alias_of(
    alt: &VettingCharacter,
    main: &VettingCharacter,
    all: &[&VettingCharacter],
) -> Option<String> {
    if also_named(alt, main) {
        return Some(format!("{} is also one of {}'s names", alt.name, main.name));
    }
    if short_form(alt, main) {
        return Some(format!("{} is a short form of {}", alt.name, main.name));
    }
    if only_title(alt, main, all) {
        return Some(format!(
            "{} is the only {} in the cast",
            main.name, alt.name
        ));
    }
    described(alt, main).map(|noun| format!("{}'s description mentions the {noun}", main.name))
}

pub fn pair(a: Uuid, b: Uuid) -> (Uuid, Uuid) {
    (a.min(b), a.max(b))
}

/// Characters who speak in turn: a line by one in the paragraph right after a
/// line by the other.
pub fn talking(lines: &[CastLine]) -> HashSet<(Uuid, Uuid)> {
    let mut out = HashSet::new();
    for a in lines {
        for b in lines
            .iter()
            .filter(|b| b.segment_index == a.segment_index + 1)
        {
            if let (Some(x), Some(y)) = (a.character_id, b.character_id)
                && x != y
            {
                out.insert(pair(x, y));
            }
        }
    }
    out
}

/// Every likely pair, the smaller part (fewer lines) into the bigger, leaving
/// out the narrator and the pairs in `apart` (by [`pair`]).
pub fn find(characters: &[VettingCharacter], apart: &HashSet<(Uuid, Uuid)>) -> Vec<Duplicate> {
    let all: Vec<&VettingCharacter> = characters.iter().filter(|c| !c.narrator).collect();
    let mut out = Vec::new();
    for (i, x) in all.iter().enumerate() {
        for y in &all[i + 1..] {
            if apart.contains(&pair(x.id, y.id)) {
                continue;
            }
            let found = alias_of(x, y, &all)
                .map(|r| (x, y, r))
                .or_else(|| alias_of(y, x, &all).map(|r| (y, x, r)));
            let Some((alt, main, reason)) = found else {
                continue;
            };
            let (from, into) = if main.line_count < alt.line_count {
                (main, alt)
            } else {
                (alt, main)
            };
            out.push(Duplicate {
                from: from.id,
                into: into.id,
                reason,
            });
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn person(name: &str, aliases: &[&str], bible: Value, line_count: i32) -> VettingCharacter {
        VettingCharacter {
            id: Uuid::now_v7(),
            name: name.into(),
            aliases: aliases.iter().map(|a| a.to_string()).collect(),
            bible,
            line_count,
            pooled: false,
            generic: false,
            narrator: name == "Narrator",
        }
    }

    fn by_name(cast: &[VettingCharacter], d: &Duplicate) -> (String, String, String) {
        let name = |id| cast.iter().find(|c| c.id == id).unwrap().name.clone();
        (name(d.from), name(d.into), d.reason.clone())
    }

    #[test]
    fn finds_the_likely_pairs() {
        let female = || json!({"gender": "female"});
        let male = || json!({"gender": "male"});
        type Case<'a> = (Vec<VettingCharacter>, &'a [(&'a str, &'a str, &'a str)]);
        let cases: Vec<Case> = vec![
            (
                vec![
                    person("Elizabeth", &[], female(), 40),
                    person("Lizzy", &[], json!({}), 3),
                ],
                &[("Lizzy", "Elizabeth", "Lizzy is a short form of Elizabeth")],
            ),
            (
                vec![
                    person("Lizzy", &[], json!({}), 40),
                    person("Elizabeth", &[], female(), 3),
                ],
                &[("Elizabeth", "Lizzy", "Lizzy is a short form of Elizabeth")],
            ),
            (
                vec![
                    person("Elizabeth Bennet", &[], female(), 40),
                    person("Lizzy Bennet", &[], json!({}), 3),
                    person("Lizzy Lucas", &[], json!({}), 3),
                ],
                &[(
                    "Lizzy Bennet",
                    "Elizabeth Bennet",
                    "Lizzy Bennet is a short form of Elizabeth Bennet",
                )],
            ),
            (
                vec![
                    person("Bill", &[], male(), 1),
                    person("Mr. William Collins", &[], male(), 9),
                ],
                &[(
                    "Bill",
                    "Mr. William Collins",
                    "Bill is a short form of Mr. William Collins",
                )],
            ),
            (
                vec![
                    person("Fitzwilliam Darcy", &["Darcy"], male(), 50),
                    person("darcy", &[], json!({}), 2),
                ],
                &[(
                    "darcy",
                    "Fitzwilliam Darcy",
                    "darcy is also one of Fitzwilliam Darcy's names",
                )],
            ),
            (
                vec![
                    person("Caroline Bingley", &[], female(), 8),
                    person("Charles Bingley", &[], male(), 20),
                    person("Miss Bingley", &[], json!({}), 2),
                ],
                &[],
            ),
            (
                vec![
                    person("Charles Bingley", &[], male(), 20),
                    person("Miss Bingley", &[], json!({}), 2),
                ],
                &[],
            ),
            (
                vec![
                    person("Charles Bingley", &[], json!({}), 20),
                    person("Mr. Bingley", &[], json!({}), 2),
                ],
                &[(
                    "Mr. Bingley",
                    "Charles Bingley",
                    "Charles Bingley is the only Mr. Bingley in the cast",
                )],
            ),
            (
                vec![
                    person(
                        "Mrs Reynolds",
                        &[],
                        json!({"role": "Housekeeper at Pemberley"}),
                        4,
                    ),
                    person("The housekeeper", &[], json!({}), 1),
                    person("a footman", &[], json!({}), 1),
                ],
                &[(
                    "The housekeeper",
                    "Mrs Reynolds",
                    "Mrs Reynolds's description mentions the housekeeper",
                )],
            ),
            (
                vec![
                    person(
                        "Mr Gardiner",
                        &[],
                        json!({"personality": ["kind"], "notes": {"work": "keeps a gardener"}}),
                        6,
                    ),
                    person("the old gardener at Pemberley", &[], json!({}), 1),
                ],
                &[(
                    "the old gardener at Pemberley",
                    "Mr Gardiner",
                    "Mr Gardiner's description mentions the gardener",
                )],
            ),
            (
                vec![
                    person("Narrator", &["Tom"], json!({}), 0),
                    person("Tom", &[], male(), 3),
                ],
                &[],
            ),
        ];
        for (cast, want) in cases {
            let got: HashSet<_> = find(&cast, &HashSet::new())
                .iter()
                .map(|d| by_name(&cast, d))
                .collect();
            let want: HashSet<_> = want
                .iter()
                .map(|(f, i, r)| (f.to_string(), i.to_string(), r.to_string()))
                .collect();
            assert_eq!(
                got,
                want,
                "{:?}",
                cast.iter().map(|c| &c.name).collect::<Vec<_>>()
            );
        }
    }

    #[test]
    fn pairs_set_apart_are_left_out() {
        let cast = vec![
            person("Thomas", &[], json!({}), 9),
            person("Tom", &[], json!({}), 2),
        ];
        let line = |segment_index, id| CastLine {
            segment_index,
            span_start: 0,
            span_end: 1,
            chapter_index: 0,
            speaker: None,
            character_id: Some(id),
            cue: None,
            source: "gemma".into(),
            not_speech: false,
        };
        let talks = talking(&[line(3, cast[0].id), line(4, cast[1].id)]);
        assert!(find(&cast, &talks).is_empty());
        assert!(talking(&[line(3, cast[0].id), line(5, cast[1].id)]).is_empty());
        assert_eq!(find(&cast, &HashSet::new()).len(), 1);
    }
}
