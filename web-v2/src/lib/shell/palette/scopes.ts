import type { SearchHit } from '#lib/api/search.js';
import type { SectionId, Shown } from '#lib/shell/menu.js';

export type HitType = SearchHit['type'];

/** The library scopes are also the sections of an "All" search. */
export type LibraryScope =
	'movies' | 'tv' | 'books' | 'audiobooks' | 'people' | 'live' | 'settings';
export type Scope = 'all' | LibraryScope | 'find' | 'ask';

export interface ScopeDef {
	id: Scope;
	label: string;
	placeholder: string;
	/** Typed at the start of the box, these switch scope. */
	prefix: RegExp | null;
	/** What to show as the shortcut, on pointer devices. */
	hint?: string;
	types?: HitType[];
	/** Only offered while one of these is in the menu. */
	needs?: SectionId[];
}

// Find new and Ask come early so a phone shows them without scrolling the chips.
export const SCOPES: ScopeDef[] = [
	{ id: 'all', label: 'All', placeholder: 'Search or ask kobbler', prefix: /^all:/i },
	{
		id: 'movies',
		label: 'Movies',
		placeholder: 'Search your movies',
		prefix: /^(movies?|films?):/i,
		hint: 'movie:',
		types: ['movie'],
		needs: ['movies']
	},
	{
		id: 'tv',
		label: 'TV',
		placeholder: 'Search your shows and episodes',
		prefix: /^(tv|shows?):/i,
		hint: 'tv:',
		types: ['tv_show', 'tv_season', 'tv_episode'],
		needs: ['tv', 'sports']
	},
	{
		id: 'books',
		label: 'Books',
		placeholder: 'Search your books and lines inside them',
		prefix: /^books?:/i,
		hint: 'book:',
		types: ['book', 'series'],
		needs: ['books']
	},
	{
		id: 'find',
		label: 'Find new',
		placeholder: "Find a movie, show or book you don't have",
		prefix: /^(\+|new:|find:)/i,
		hint: '+',
		needs: ['movies', 'tv', 'books', 'audiobooks']
	},
	{
		id: 'ask',
		label: 'Ask',
		placeholder: 'Ask about your library',
		prefix: /^(\?|ask:)/i,
		hint: '?'
	},
	{
		id: 'audiobooks',
		label: 'Audiobooks',
		placeholder: 'Search your audiobooks',
		prefix: /^(audio|audiobooks?):/i,
		hint: 'audio:',
		types: ['book'],
		needs: ['audiobooks']
	},
	{
		id: 'people',
		label: 'People',
		placeholder: 'Search cast, crew and authors',
		prefix: /^(@|people:|person:)/i,
		hint: '@',
		types: ['person', 'author'],
		needs: ['movies', 'tv', 'books', 'audiobooks']
	},
	{
		id: 'live',
		label: 'Live TV',
		placeholder: 'Search channels and programmes',
		prefix: /^live:/i,
		hint: 'live:',
		types: ['livetv_channel', 'livetv_guide', 'iptv_channel', 'iptv_epg'],
		needs: ['livetv', 'iptv']
	},
	{
		id: 'settings',
		label: 'Settings',
		placeholder: 'Search settings and pages',
		prefix: /^(#|>|settings?:|pages?:)/i,
		hint: '#',
		types: ['page']
	}
];

const BY_ID = new Map(SCOPES.map((s) => [s.id, s]));
export const scopeDef = (id: Scope): ScopeDef => BY_ID.get(id)!;

export const isScope = (v: string | null | undefined): v is Scope => !!v && BY_ID.has(v as Scope);

/** Chat and the metadata providers answer 403 on a kids profile (crates/routes/src/kids_guard.rs). */
export function scopesFor(p: { isKids: boolean; canAsk: boolean; on: Shown }): ScopeDef[] {
	return SCOPES.filter((s) => {
		if (s.id === 'ask') return p.canAsk && !p.isKids;
		if (s.id === 'find' && p.isKids) return false;
		return !s.needs || s.needs.some((id) => p.on.has(id));
	});
}

/** Turns a typed prefix ("@den", "movie: dune") into its scope and the rest of the text. */
export function takePrefix(raw: string, scopes: ScopeDef[]): { scope: Scope; q: string } | null {
	const text = raw.trimStart();
	for (const s of scopes) {
		const m = s.prefix && text.match(s.prefix);
		if (m) return { scope: s.id, q: text.slice(m[0].length).trimStart() };
	}
	return null;
}

export function stepScope(scopes: ScopeDef[], current: Scope, by: 1 | -1): Scope {
	const i = scopes.findIndex((s) => s.id === current);
	return scopes[(i + by + scopes.length) % scopes.length].id;
}
