//! Kobbler numbers episodes the way its primary provider (TMDB) airs them. TVDB
//! and TVMaze split double episodes and seasons their own way, so their episodes
//! are matched to Kobbler's by air date, never by number alone.

use time::Date;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Numbered {
    pub season: i32,
    pub episode: i32,
    pub aired: Option<Date>,
}

/// For each foreign episode, the index of the canonical episode it is.
///
/// The one with the same number is it when their air dates agree; otherwise the
/// one that aired that day, if only one did. Each canonical episode is claimed
/// once, so a two-part premiere counted as one episode takes only the first part.
pub fn match_episodes(foreign: &[Numbered], canonical: &[Numbered]) -> Vec<Option<usize>> {
    let mut claimed = vec![false; canonical.len()];
    foreign
        .iter()
        .map(|f| {
            let by_number = canonical.iter().enumerate().position(|(i, c)| {
                !claimed[i]
                    && (c.season, c.episode) == (f.season, f.episode)
                    && dates_agree(c.aired, f.aired)
            });
            let found = by_number.or_else(|| {
                let aired = f.aired?;
                let mut same_day = (0..canonical.len())
                    .filter(|&i| !claimed[i] && canonical[i].aired == Some(aired));
                match (same_day.next(), same_day.next()) {
                    (Some(i), None) => Some(i),
                    _ => None,
                }
            });
            if let Some(i) = found {
                claimed[i] = true;
            }
            found
        })
        .collect()
}

/// A day either way: TVMaze and TVDB date by the network's time zone, TMDB often by the US one.
fn dates_agree(a: Option<Date>, b: Option<Date>) -> bool {
    match (a, b) {
        (Some(a), Some(b)) => (a - b).whole_days().abs() <= 1,
        _ => true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use time::macros::date;

    fn ep(season: i32, episode: i32, aired: Option<Date>) -> Numbered {
        Numbered {
            season,
            episode,
            aired,
        }
    }

    #[test]
    fn two_canonical_episodes_on_one_day_need_the_number_to_choose() {
        let d = Some(date!(2026 - 01 - 05));
        let canonical = [ep(1, 1, d), ep(1, 2, d)];
        assert_eq!(match_episodes(&[ep(1, 2, d)], &canonical), [Some(1)]);
        assert_eq!(match_episodes(&[ep(2, 7, d)], &canonical), [None]);
    }
}
