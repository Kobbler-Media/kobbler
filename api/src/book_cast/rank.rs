//! Who most likely says a line, guessed from the text around it and the lines
//! already placed, without asking a model.

use std::collections::HashMap;

use serde::Serialize;
use uuid::Uuid;

use super::words::mentions;
use kobbler_db::cast_rules::carry::same_name;
use kobbler_db::repositories::book_cast_vetting::VettingCharacter;
use kobbler_db::repositories::book_casts::CastLine;

pub const MOST: usize = 8;
/// Paragraphs either side of a line that still count as the same conversation.
const NEAR: i32 = 8;

#[derive(Debug, Serialize, PartialEq)]
pub struct Suggestion {
    pub character_id: Uuid,
    pub name: String,
    pub reason: String,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct ExchangeLine {
    pub segment_index: i32,
    pub span_start: i32,
    pub character_id: Uuid,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct Exchange {
    pub lines: Vec<ExchangeLine>,
    pub note: String,
}

fn names(c: &VettingCharacter) -> impl Iterator<Item = &str> {
    std::iter::once(c.name.as_str()).chain(c.aliases.iter().map(String::as_str))
}

fn next_paragraph(a: &CastLine, b: &CastLine) -> bool {
    b.segment_index == a.segment_index + 1
}

/// The speakers a line can go to: everyone but the narrator.
struct Cast<'a>(HashMap<Uuid, &'a VettingCharacter>);

impl<'a> Cast<'a> {
    fn of(characters: &'a [VettingCharacter]) -> Self {
        Self(
            characters
                .iter()
                .filter(|c| !c.narrator)
                .map(|c| (c.id, c))
                .collect(),
        )
    }

    fn known(&self, line: &CastLine) -> Option<&'a VettingCharacter> {
        line.character_id.and_then(|id| self.0.get(&id).copied())
    }
}

/// The narration either side of the quote within its paragraph, up to the
/// quotes next to it: after first, as a tag usually follows its line.
fn narration<'t>(paragraph: &'t str, lines: &[CastLine], line: &CastLine) -> [&'t str; 2] {
    let same: Vec<&CastLine> = lines
        .iter()
        .filter(|l| l.segment_index == line.segment_index && l.span_start != line.span_start)
        .collect();
    let end = line.span_end as usize;
    let start = line.span_start as usize;
    let post_end = same
        .iter()
        .map(|l| l.span_start as usize)
        .filter(|&s| s >= end)
        .min()
        .unwrap_or(paragraph.len());
    let pre_start = same
        .iter()
        .map(|l| l.span_end as usize)
        .filter(|&e| e <= start)
        .max()
        .unwrap_or(0);
    [
        paragraph.get(end..post_end).unwrap_or(""),
        paragraph.get(pre_start..start).unwrap_or(""),
    ]
}

/// Ranked guesses for who says `lines[at]`, best first. `lines` are its
/// chapter's in book order; `paragraph` is the text of the line's own paragraph.
pub fn suggest(
    characters: &[VettingCharacter],
    lines: &[CastLine],
    at: usize,
    paragraph: &str,
) -> Vec<Suggestion> {
    let cast = Cast::of(characters);
    let line = &lines[at];
    let mut best: HashMap<Uuid, (i32, String)> = HashMap::new();
    let mut offer = |id: Uuid, score: i32, reason: String| {
        let entry = best.entry(id).or_insert((i32::MIN, String::new()));
        if score > entry.0 {
            *entry = (score, reason);
        }
    };

    let [after, before] = narration(paragraph, lines, line);
    for c in cast.0.values() {
        if names(c).any(|n| mentions(after, n)) {
            offer(c.id, 100, "Named next to the line".into());
        } else if names(c).any(|n| mentions(before, n)) {
            offer(c.id, 95, "Named next to the line".into());
        }
        if let Some(speaker) = line.speaker.as_deref()
            && names(c).any(|n| same_name(n, speaker))
        {
            offer(c.id, 90, format!("The first read guessed {speaker}"));
        }
    }

    if at >= 2 {
        let (a_line, b_line) = (&lines[at - 1], &lines[at - 2]);
        if next_paragraph(a_line, line)
            && next_paragraph(b_line, a_line)
            && let (Some(a), Some(b)) = (cast.known(a_line), cast.known(b_line))
            && a.id != b.id
        {
            offer(
                b.id,
                80,
                format!("Answers {}, who spoke just before", a.name),
            );
            offer(a.id, 40, "Spoke just before".into());
        }
    }

    for (i, other) in lines.iter().enumerate() {
        let Some(c) = cast.known(other) else { continue };
        if i == at {
            continue;
        }
        let distance = (other.segment_index - line.segment_index).abs();
        if distance <= NEAR {
            offer(c.id, 30 + NEAR - distance, "In this conversation".into());
        } else if i < at {
            offer(c.id, 20, "Speaks earlier in this chapter".into());
        } else {
            offer(c.id, 15, "Speaks later in this chapter".into());
        }
    }

    for c in cast.0.values() {
        offer(c.id, 0, "One of the main characters".into());
    }

    let mut ranked: Vec<(i32, &VettingCharacter, String)> = best
        .into_iter()
        .map(|(id, (score, reason))| (score, cast.0[&id], reason))
        .collect();
    ranked.sort_by(|x, y| {
        y.0.cmp(&x.0)
            .then(y.1.line_count.cmp(&x.1.line_count))
            .then_with(|| x.1.name.cmp(&y.1.name))
    });
    ranked
        .into_iter()
        .take(MOST)
        .map(|(_, c, reason)| Suggestion {
            character_id: c.id,
            name: c.name.clone(),
            reason,
        })
        .collect()
}

/// The back-and-forth of open lines `lines[at]` is part of, filled in by
/// alternating the two speakers just before it, or else the two just after.
pub fn exchange(
    characters: &[VettingCharacter],
    lines: &[CastLine],
    at: usize,
) -> Option<Exchange> {
    let cast = Cast::of(characters);
    if !lines[at].needs_speaker() {
        return None;
    }
    let mut start = at;
    while start > 0
        && lines[start - 1].needs_speaker()
        && next_paragraph(&lines[start - 1], &lines[start])
    {
        start -= 1;
    }
    let mut end = at;
    while end + 1 < lines.len()
        && lines[end + 1].needs_speaker()
        && next_paragraph(&lines[end], &lines[end + 1])
    {
        end += 1;
    }
    let run = &lines[start..=end];
    if run.len() < 2 {
        return None;
    }
    let pair = |near: usize, far: usize, first: &CastLine| {
        let (near, far) = (lines.get(near)?, lines.get(far)?);
        let adjacent = if near.segment_index < first.segment_index {
            next_paragraph(near, first) && next_paragraph(far, near)
        } else {
            next_paragraph(first, near) && next_paragraph(near, far)
        };
        let (a, b) = (cast.known(near)?, cast.known(far)?);
        (adjacent && a.id != b.id).then_some((a, b))
    };
    let (order, note): (Vec<&VettingCharacter>, _) = if let Some((a, b)) = start
        .checked_sub(2)
        .and_then(|far| pair(start - 1, far, &run[0]))
    {
        let order = (0..run.len())
            .map(|i| if i.is_multiple_of(2) { b } else { a })
            .collect();
        (
            order,
            format!(
                "Counting on from {} and {} just before, the open lines go",
                b.name, a.name
            ),
        )
    } else if let Some((c, d)) = pair(end + 1, end + 2, &run[run.len() - 1]) {
        let last = run.len() - 1;
        let order = (0..run.len())
            .map(|i| if (last - i).is_multiple_of(2) { d } else { c })
            .collect();
        (
            order,
            format!(
                "{} speaks right after this back-and-forth, so counting back, the open lines go",
                c.name
            ),
        )
    } else {
        return None;
    };
    let names: Vec<&str> = order.iter().map(|c| c.name.as_str()).collect();
    Some(Exchange {
        lines: run
            .iter()
            .zip(&order)
            .map(|(l, c)| ExchangeLine {
                segment_index: l.segment_index,
                span_start: l.span_start,
                character_id: c.id,
            })
            .collect(),
        note: format!("{note} {}.", names.join(", ")),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn person(name: &str, line_count: i32) -> VettingCharacter {
        VettingCharacter {
            id: Uuid::now_v7(),
            name: name.into(),
            aliases: Vec::new(),
            bible: json!({}),
            line_count,
            pooled: false,
            generic: false,
            narrator: name == "Narrator",
        }
    }

    /// One line a paragraph from 10 on, each said by the named character, or
    /// open when the name is "?".
    fn lines_of(cast: &[VettingCharacter], who: &[&str]) -> Vec<CastLine> {
        who.iter()
            .enumerate()
            .map(|(i, w)| CastLine {
                segment_index: 10 + i as i32,
                span_start: 0,
                span_end: 4,
                chapter_index: 0,
                speaker: None,
                character_id: cast.iter().find(|c| c.name == *w).map(|c| c.id),
                cue: None,
                source: "gemma".into(),
                not_speech: false,
            })
            .collect()
    }

    fn cast() -> Vec<VettingCharacter> {
        vec![
            person("Narrator", 0),
            person("Ann", 9),
            person("Tom", 5),
            person("Lizzy", 2),
            person("Sam", 1),
        ]
    }

    #[test]
    fn ranks_by_the_strongest_clue() {
        let cast = cast();
        let far: Vec<&str> = std::iter::once("Sam")
            .chain(std::iter::repeat_n("-", 12))
            .chain(["Ann", "Tom", "?"])
            .collect();
        type Case<'a> = (
            &'a [&'a str],
            usize,
            &'a str,
            Option<&'a str>,
            &'a [(&'a str, &'a str)],
        );
        let cases: [Case; 5] = [
            (
                &["Ann", "Tom", "?"],
                2,
                "\u{201c}Hm,\u{201d} said she.",
                None,
                &[
                    ("Ann", "Answers Tom, who spoke just before"),
                    ("Tom", "Spoke just before"),
                    ("Lizzy", "One of the main characters"),
                    ("Sam", "One of the main characters"),
                ],
            ),
            (
                &["Ann", "Tom", "?"],
                2,
                "\u{201c}Hm,\u{201d} replied Lizzy.",
                None,
                &[
                    ("Lizzy", "Named next to the line"),
                    ("Ann", "Answers Tom, who spoke just before"),
                    ("Tom", "Spoke just before"),
                    ("Sam", "One of the main characters"),
                ],
            ),
            (
                &["Ann", "-", "?"],
                2,
                "\u{201c}Hm.\u{201d}",
                Some("sam"),
                &[
                    ("Sam", "The first read guessed sam"),
                    ("Ann", "In this conversation"),
                    ("Tom", "One of the main characters"),
                    ("Lizzy", "One of the main characters"),
                ],
            ),
            (
                &far,
                15,
                "\u{201c}Hm.\u{201d}",
                None,
                &[
                    ("Ann", "Answers Tom, who spoke just before"),
                    ("Tom", "Spoke just before"),
                    ("Sam", "Speaks earlier in this chapter"),
                    ("Lizzy", "One of the main characters"),
                ],
            ),
            (
                &["?", "-", "-", "-", "-", "-", "-", "-", "-", "-", "Lizzy"],
                0,
                "\u{201c}Hm.\u{201d}",
                None,
                &[
                    ("Lizzy", "Speaks later in this chapter"),
                    ("Ann", "One of the main characters"),
                    ("Tom", "One of the main characters"),
                    ("Sam", "One of the main characters"),
                ],
            ),
        ];
        for (who, at, paragraph, speaker, want) in cases {
            let mut lines = lines_of(&cast, who);
            lines[at].span_end = paragraph.find('\u{201d}').map_or(0, |i| i + 3) as i32;
            lines[at].speaker = speaker.map(str::to_string);
            let got: Vec<(String, String)> = suggest(&cast, &lines, at, paragraph)
                .into_iter()
                .map(|s| (s.name, s.reason))
                .collect();
            let want: Vec<(String, String)> = want
                .iter()
                .map(|(n, r)| (n.to_string(), r.to_string()))
                .collect();
            assert_eq!(got, want, "{who:?} at {at}");
        }
    }

    #[test]
    fn never_more_than_eight_and_never_the_narrator() {
        let mut cast = cast();
        cast.extend((0..10).map(|i| person(&format!("Extra {i}"), 0)));
        let lines = lines_of(&cast, &["?"]);
        let got = suggest(&cast, &lines, 0, "");
        assert_eq!(got.len(), MOST);
        assert!(got.iter().all(|s| s.name != "Narrator"));
    }

    #[test]
    fn an_exchange_alternates_from_its_neighbours() {
        let cast = cast();
        type Case<'a> = (&'a [&'a str], usize, Option<(&'a [&'a str], &'a str)>);
        let cases: [Case; 6] = [
            (
                &["Ann", "Tom", "?", "?", "?"],
                3,
                Some((
                    &["Ann", "Tom", "Ann"],
                    "Counting on from Ann and Tom just before, the open lines go Ann, Tom, Ann.",
                )),
            ),
            (
                &["?", "?", "Lizzy", "Tom"],
                0,
                Some((
                    &["Lizzy", "Tom"],
                    "Lizzy speaks right after this back-and-forth, so counting back, the open lines go Lizzy, Tom.",
                )),
            ),
            (
                &["?", "?", "?", "Lizzy", "Tom"],
                1,
                Some((
                    &["Tom", "Lizzy", "Tom"],
                    "Lizzy speaks right after this back-and-forth, so counting back, the open lines go Tom, Lizzy, Tom.",
                )),
            ),
            (&["Ann", "Ann", "?", "?"], 2, None),
            (&["Ann", "Tom", "?", "Lizzy"], 2, None),
            (&["Narrator", "Tom", "?", "?"], 3, None),
        ];
        for (who, at, want) in cases {
            let lines = lines_of(&cast, who);
            let got = exchange(&cast, &lines, at).map(|e| {
                let names: Vec<String> = e
                    .lines
                    .iter()
                    .map(|l| {
                        cast.iter()
                            .find(|c| c.id == l.character_id)
                            .unwrap()
                            .name
                            .clone()
                    })
                    .collect();
                (names, e.note)
            });
            let want = want.map(|(n, note)| {
                (
                    n.iter().map(|s| s.to_string()).collect::<Vec<_>>(),
                    note.to_string(),
                )
            });
            assert_eq!(got, want, "{who:?} at {at}");
        }
    }

    #[test]
    fn an_exchange_takes_only_open_lines_in_following_paragraphs() {
        let cast = cast();
        let mut lines = lines_of(&cast, &["Ann", "Tom", "?", "?", "?"]);
        lines[4].segment_index += 1;
        let e = exchange(&cast, &lines, 2).unwrap();
        assert_eq!(e.lines.len(), 2);
        assert!(
            exchange(&cast, &lines, 0).is_none(),
            "a placed line has none"
        );
    }
}
