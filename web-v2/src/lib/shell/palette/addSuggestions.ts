import type { SearchSuggestion } from '#lib/api/search.js';
import { link } from '#lib/shell/link.js';

export interface AddSuggestion {
	key: string;
	title: string;
	kind: string;
	href: string;
}

const KINDS = { movie: 'Movie', tv: 'TV series', book: 'Book' } as const;
type Addable = keyof typeof KINDS;
const addable = (t: string): t is Addable => t in KINDS;

/** Titles worth offering to add: not in the library, and not already a library row in the palette. */
export function addSuggestions(
	list: SearchSuggestion[],
	shownTitles: string[],
	limit = 4
): AddSuggestion[] {
	const shown = new Set(shownTitles.map((t) => t.toLowerCase()));
	const out = new Map<string, AddSuggestion>();
	for (const s of list) {
		if (s.source === 'library' || !addable(s.media_type) || shown.has(s.title.toLowerCase()))
			continue;
		const key = `add:${s.media_type}:${s.title.toLowerCase()}`;
		if (!out.has(key))
			out.set(key, {
				key,
				title: s.title,
				kind: KINDS[s.media_type],
				href: link('/search', { q: s.title, add: '1', kind: s.media_type })
			});
	}
	return [...out.values()].slice(0, limit);
}
