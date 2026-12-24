/** Mirrors crates/core/src/sections.rs: parts of kobbler a server or a person can do without. */
export const SECTIONS = {
	movies: 'Movies',
	tv: 'TV shows',
	sports: 'Sports',
	livetv: 'Live TV',
	iptv: 'IPTV',
	audiobooks: 'Audiobooks',
	books: 'Books'
} as const;

export type SectionId = keyof typeof SECTIONS;

export const SECTION_IDS = Object.keys(SECTIONS) as SectionId[];

export interface MenuEntry {
	id: string;
	hidden: boolean;
}

/** The menu before the server has answered for the first time. */
export const DEFAULT_MENU: MenuEntry[] = [...SECTION_IDS, 'watchlist', 'calendar'].map((id) => ({
	id,
	hidden: false
}));

export type Shown = ReadonlySet<string>;

export const shownIds = (menu: MenuEntry[]): Shown =>
	new Set(menu.filter((e) => !e.hidden).map((e) => e.id));

/** Every section this server has, hidden by this person or not. */
export const offeredIds = (menu: MenuEntry[]): Shown => new Set(menu.map((e) => e.id));

const READING: SectionId[] = ['books', 'audiobooks'];

const PAGES: [prefix: string, needs: string[]][] = [
	['/movies', ['movies']],
	['/tv', ['tv']],
	['/sports', ['sports']],
	['/books', ['books']],
	['/audiobooks', ['audiobooks']],
	['/authors', READING],
	['/series', READING],
	['/shelves', READING],
	['/people', ['movies', 'tv']],
	['/livetv/iptv', ['iptv']],
	['/livetv', ['livetv', 'iptv']],
	['/watchlist', ['watchlist']],
	['/calendar', ['calendar']]
];

/** The menu entries a page belongs to; it is of use while any of them is on. */
export function pageNeeds(path: string): string[] | undefined {
	return PAGES.find(([p]) => path === p || path.startsWith(p + '/'))?.[1];
}

export function inMenu(path: string, on: Shown): boolean {
	return pageNeeds(path)?.some((id) => on.has(id)) ?? true;
}

/** The name of what is off, when a page belongs to sections the server does not have. */
export function turnedOff(
	path: string,
	offered: Shown
): { ids: SectionId[]; label: string } | null {
	if (inMenu(path, offered)) return null;
	const ids = (pageNeeds(path) ?? []).filter((id): id is SectionId => id in SECTIONS);
	return ids.length ? { ids, label: ids.map((id) => SECTIONS[id]).join(' and ') } : null;
}

/** Puts `ids` in the places those entries hold now and leaves the rest of the menu where it is,
 *  so moving what this app shows never disturbs what only another one does. */
export function reorder(menu: MenuEntry[], ids: string[]): MenuEntry[] {
	const moved = ids.flatMap((id) => menu.find((e) => e.id === id) ?? []);
	const next = moved.values();
	return menu.map((e) => (ids.includes(e.id) ? next.next().value! : e));
}
