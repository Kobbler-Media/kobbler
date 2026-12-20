import { getTitleSuggestions } from '#lib/api/index.js';
import { joinMeta } from '#lib/media/format.js';
import type { FindKind } from './find.js';

export interface Suggestion {
	title: string;
	kind: string;
}

const KIND: Record<string, string> = {
	movie: 'Movie',
	tv: 'TV series',
	book: 'Book',
	author: 'Author'
};
const LIMIT = 4;

/** Titles that finish what was typed. One that is already typed in full has nothing to add. */
export async function suggestTitles(q: string, kinds: FindKind[]): Promise<Suggestion[]> {
	// They only save typing: the search itself goes on without them.
	const found = await getTitleSuggestions(q, kinds, LIMIT + 1).catch(() => []);
	const byTitle = new Map<string, Suggestion>();
	for (const s of found) {
		const key = s.title.toLowerCase();
		if (key === q.trim().toLowerCase()) continue;
		const kind = KIND[s.media_type] ?? '';
		const have = byTitle.get(key);
		if (!have) byTitle.set(key, { title: s.title, kind });
		else if (!have.kind.includes(kind)) have.kind = joinMeta(have.kind, kind) ?? kind;
	}
	return [...byTitle.values()].slice(0, LIMIT);
}
