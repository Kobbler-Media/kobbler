//! The shared background voices pooled speakers are read with, one per gender
//! and age, any of which the admin can turn off.

pub type Bucket = (&'static str, &'static str);

pub const GENDERS: [&str; 3] = ["female", "male", "neutral"];
pub const AGES: [&str; 4] = ["child", "young", "adult", "older"];

pub fn all() -> impl Iterator<Item = Bucket> {
    GENDERS
        .into_iter()
        .flat_map(|g| AGES.into_iter().map(move |a| (g, a)))
}

pub fn key((gender, age): Bucket) -> String {
    format!("{gender}/{age}")
}

pub fn parse(key: &str) -> Option<Bucket> {
    all().find(|b| self::key(*b) == key)
}

pub fn preset_name((gender, age): Bucket) -> String {
    format!("Pooled {gender} {age}")
}

pub fn description((gender, age): Bucket) -> String {
    let who = match (gender, age) {
        ("female", "child") => "A young girl",
        ("male", "child") => "A young boy",
        (_, "child") => "A child",
        ("female", "young") => "A young woman",
        ("male", "young") => "A young man",
        ("female", "older") => "An older woman",
        ("male", "older") => "An older man",
        ("female", _) => "A woman",
        ("male", _) => "A man",
        (_, "young") => "A young adult",
        (_, "older") => "An older adult",
        _ => "An adult",
    };
    format!("{who} with a natural, everyday voice, a neutral accent and a moderate pace.")
}

fn gender_steps(a: &str, b: &str) -> usize {
    match (a, b) {
        _ if a == b => 0,
        ("neutral", _) | (_, "neutral") => 1,
        _ => 2,
    }
}

fn age_steps(a: &str, b: &str) -> usize {
    let at = |x: &str| AGES.iter().position(|y| *y == x).unwrap_or(2);
    at(a).abs_diff(at(b))
}

/// The enabled voice closest to the one wanted. A step in gender outweighs any
/// age gap, and ties go to the younger voice.
pub fn nearest(want: Bucket, off: &[String]) -> Bucket {
    all()
        .filter(|b| !off.contains(&key(*b)))
        .min_by_key(|b| gender_steps(want.0, b.0) * AGES.len() + age_steps(want.1, b.1))
        .unwrap_or(want)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_nearest_enabled_voice() {
        let cases: [(Bucket, &[&str], Bucket); 8] = [
            (("female", "adult"), &[], ("female", "adult")),
            (("female", "adult"), &["female/adult"], ("female", "young")),
            (
                ("female", "adult"),
                &["female/adult", "female/young"],
                ("female", "older"),
            ),
            (
                ("female", "child"),
                &[
                    "female/child",
                    "female/young",
                    "female/adult",
                    "female/older",
                ],
                ("neutral", "child"),
            ),
            (
                ("male", "older"),
                &[
                    "male/child",
                    "male/young",
                    "male/adult",
                    "male/older",
                    "neutral/older",
                ],
                ("neutral", "adult"),
            ),
            (
                ("neutral", "adult"),
                &[
                    "neutral/child",
                    "neutral/young",
                    "neutral/adult",
                    "neutral/older",
                ],
                ("female", "adult"),
            ),
            (
                ("male", "young"),
                &[
                    "male/child",
                    "male/young",
                    "male/adult",
                    "male/older",
                    "neutral/child",
                    "neutral/young",
                    "neutral/adult",
                    "neutral/older",
                ],
                ("female", "young"),
            ),
            (("male", "child"), &["male/adult"], ("male", "child")),
        ];
        for (want, off, got) in cases {
            let off: Vec<String> = off.iter().map(|s| s.to_string()).collect();
            assert_eq!(nearest(want, &off), got, "{want:?} with {off:?} off");
        }
    }

    #[test]
    fn keys_round_trip() {
        assert_eq!(all().count(), 12);
        for b in all() {
            assert_eq!(parse(&key(b)), Some(b));
        }
        assert_eq!(parse("female/ancient"), None);
    }
}
