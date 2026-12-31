//! The parts of kobbler a server or a person can do without, and the menu built from them.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Section {
    Movies,
    Tv,
    Sports,
    Livetv,
    Iptv,
    Audiobooks,
    Books,
}

impl Section {
    pub const ALL: [Section; 7] = [
        Section::Movies,
        Section::Tv,
        Section::Sports,
        Section::Livetv,
        Section::Iptv,
        Section::Audiobooks,
        Section::Books,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Section::Movies => "movies",
            Section::Tv => "tv",
            Section::Sports => "sports",
            Section::Livetv => "livetv",
            Section::Iptv => "iptv",
            Section::Audiobooks => "audiobooks",
            Section::Books => "books",
        }
    }

    pub fn parse(id: &str) -> Option<Section> {
        Self::ALL.into_iter().find(|s| s.as_str() == id)
    }
}

/// The API refuses these to a Kids profile (`kids_guard` in the routes crate).
pub const KIDS_BLOCKED: SectionSet =
    SectionSet::of(&[Section::Sports, Section::Livetv, Section::Iptv]);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SectionSet(u8);

impl SectionSet {
    pub const NONE: SectionSet = SectionSet(0);
    pub const ALL: SectionSet = SectionSet::of(&Section::ALL);

    pub const fn of(sections: &[Section]) -> Self {
        let mut bits = 0;
        let mut i = 0;
        while i < sections.len() {
            bits |= 1 << sections[i] as u8;
            i += 1;
        }
        SectionSet(bits)
    }

    pub const fn has(self, section: Section) -> bool {
        self.0 & (1 << section as u8) != 0
    }

    pub const fn any(self, sections: &[Section]) -> bool {
        self.0 & SectionSet::of(sections).0 != 0
    }

    pub const fn without(self, other: SectionSet) -> Self {
        SectionSet(self.0 & !other.0)
    }

    pub const fn meets(self, other: SectionSet) -> bool {
        self.0 & other.0 != 0
    }

    /// Whether a title of this `media_type` belongs to a section in the set. Something that
    /// belongs to no section always does.
    pub fn has_title(self, media_type: &str) -> bool {
        match media_type {
            "movie" => self.has(Section::Movies),
            "tv" => self.has(Section::Tv),
            "sport" | "sports" => self.has(Section::Sports),
            "livetv" => self.has(Section::Livetv),
            "iptv" => self.has(Section::Iptv),
            "audiobook" => self.has(Section::Audiobooks),
            "book" => self.any(&[Section::Books, Section::Audiobooks]),
            _ => true,
        }
    }
}

impl FromIterator<Section> for SectionSet {
    fn from_iter<I: IntoIterator<Item = Section>>(iter: I) -> Self {
        iter.into_iter()
            .fold(SectionSet::NONE, |set, s| SectionSet(set.0 | 1 << s as u8))
    }
}

/// Everything in the menu that can be moved or hidden, in the order nobody has changed.
/// Clients skip the ones they have no page for.
pub const DEFAULT_MENU: [&str; 13] = [
    "discover",
    "movies",
    "tv",
    "sports",
    "livetv",
    "iptv",
    "audiobooks",
    "books",
    "watchlist",
    "offline",
    "downloads",
    "calendar",
    "activity",
];

/// One person's changes to the menu, as stored in `users.menu`. Ids stay plain strings so a
/// stored one that no longer exists is skipped instead of failing the sign-in that reads it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct MenuPrefs {
    #[serde(default)]
    pub order: Vec<String>,
    #[serde(default)]
    pub hidden: Vec<String>,
}

impl MenuPrefs {
    /// The first id that is not a menu entry, or that is listed twice.
    pub fn invalid_id(&self) -> Option<&str> {
        [&self.order, &self.hidden].into_iter().find_map(|ids| {
            ids.iter().enumerate().find_map(|(i, id)| {
                (!DEFAULT_MENU.contains(&id.as_str()) || ids[..i].contains(id))
                    .then_some(id.as_str())
            })
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct MenuEntry {
    pub id: &'static str,
    pub hidden: bool,
}

/// What this server offers a profile, whatever the person has hidden.
pub fn offered(disabled: SectionSet, is_kids: bool) -> SectionSet {
    let on = SectionSet::ALL.without(disabled);
    if is_kids {
        on.without(KIDS_BLOCKED)
    } else {
        on
    }
}

/// The sections this person sees.
pub fn visible(disabled: SectionSet, is_kids: bool, prefs: Option<&MenuPrefs>) -> SectionSet {
    let hidden = prefs
        .iter()
        .flat_map(|p| &p.hidden)
        .filter_map(|id| Section::parse(id))
        .collect();
    offered(disabled, is_kids).without(hidden)
}

/// The person's menu in order. An entry their saved order has never heard of goes in after
/// the one it follows by default.
pub fn menu(disabled: SectionSet, is_kids: bool, prefs: Option<&MenuPrefs>) -> Vec<MenuEntry> {
    let known = |id: &str| DEFAULT_MENU.into_iter().find(|d| *d == id);
    let mut order: Vec<&'static str> = Vec::with_capacity(DEFAULT_MENU.len());
    for id in prefs
        .iter()
        .flat_map(|p| &p.order)
        .filter_map(|id| known(id))
    {
        if !order.contains(&id) {
            order.push(id);
        }
    }
    for (i, id) in DEFAULT_MENU.into_iter().enumerate() {
        if order.contains(&id) {
            continue;
        }
        let at = match i.checked_sub(1) {
            Some(before) => order
                .iter()
                .position(|o| *o == DEFAULT_MENU[before])
                .map_or(order.len(), |p| p + 1),
            None => 0,
        };
        order.insert(at, id);
    }
    let offered = offered(disabled, is_kids);
    // Discover lists films and shows, and its lists are closed to Kids profiles.
    let discovers =
        !is_kids && visible(disabled, is_kids, prefs).any(&[Section::Movies, Section::Tv]);
    order
        .into_iter()
        .filter(|id| *id != "discover" || discovers)
        .filter(|id| Section::parse(id).is_none_or(|s| offered.has(s)))
        .map(|id| MenuEntry {
            id,
            hidden: prefs.is_some_and(|p| p.hidden.iter().any(|h| h == id)),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn prefs(order: &[&str], hidden: &[&str]) -> MenuPrefs {
        let own = |ids: &[&str]| ids.iter().map(|s| s.to_string()).collect();
        MenuPrefs {
            order: own(order),
            hidden: own(hidden),
        }
    }

    fn ids(menu: &[MenuEntry]) -> Vec<&str> {
        menu.iter().map(|e| e.id).collect()
    }

    #[test]
    fn untouched_menu_is_the_default() {
        let m = menu(SectionSet::NONE, false, None);
        assert_eq!(ids(&m), DEFAULT_MENU);
        assert!(m.iter().all(|e| !e.hidden));
    }

    #[test]
    fn menu_merges_server_kids_and_personal_choices() {
        let rest = ["watchlist", "offline", "downloads", "calendar", "activity"];
        let full: Vec<&str> = [
            "discover",
            "books",
            "movies",
            "tv",
            "sports",
            "livetv",
            "iptv",
            "audiobooks",
        ]
        .into_iter()
        .chain(rest)
        .collect();
        for (name, disabled, kids, p, want) in [
            (
                "moved to the front",
                SectionSet::NONE,
                false,
                prefs(&full, &[]),
                full.clone(),
            ),
            (
                "off for everyone",
                SectionSet::of(&[Section::Books, Section::Iptv]),
                false,
                prefs(&full, &[]),
                full.iter()
                    .copied()
                    .filter(|i| !["books", "iptv"].contains(i))
                    .collect(),
            ),
            (
                "kids",
                SectionSet::NONE,
                true,
                prefs(&[], &[]),
                DEFAULT_MENU
                    .into_iter()
                    .filter(|i| !["discover", "sports", "livetv", "iptv"].contains(i))
                    .collect(),
            ),
            (
                "an unknown id is skipped and a missing one keeps its neighbour",
                SectionSet::NONE,
                false,
                prefs(
                    &[
                        "books",
                        "radio",
                        "tv",
                        "movies",
                        "sports",
                        "iptv",
                        "audiobooks",
                    ],
                    &[],
                ),
                [
                    "discover",
                    "books",
                    "watchlist",
                    "offline",
                    "downloads",
                    "calendar",
                    "activity",
                ]
                .into_iter()
                .chain(["tv", "movies", "sports", "livetv", "iptv", "audiobooks"])
                .collect(),
            ),
        ] {
            assert_eq!(ids(&menu(disabled, kids, Some(&p))), want, "{name}");
        }
    }

    #[test]
    fn hidden_entries_stay_listed_but_are_not_visible() {
        let p = prefs(&[], &["books", "calendar", "gone"]);
        let m = menu(SectionSet::NONE, false, Some(&p));
        let hidden: Vec<&str> = m.iter().filter(|e| e.hidden).map(|e| e.id).collect();
        assert_eq!(hidden, ["books", "calendar"]);
        let seen = visible(SectionSet::of(&[Section::Tv]), false, Some(&p));
        assert!(!seen.has(Section::Books) && !seen.has(Section::Tv) && seen.has(Section::Movies));
    }

    #[test]
    fn a_menu_with_unknown_or_repeated_ids_is_refused() {
        assert_eq!(prefs(&["tv", "movies"], &["books"]).invalid_id(), None);
        assert_eq!(prefs(&["tv", "radio"], &[]).invalid_id(), Some("radio"));
        assert_eq!(prefs(&["tv", "tv"], &[]).invalid_id(), Some("tv"));
        assert_eq!(prefs(&[], &["home"]).invalid_id(), Some("home"));
    }

    #[test]
    fn every_section_is_in_the_menu() {
        for s in Section::ALL {
            assert!(DEFAULT_MENU.contains(&s.as_str()));
            assert_eq!(Section::parse(s.as_str()), Some(s));
        }
    }
}
