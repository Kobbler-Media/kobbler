import type { Book } from '#lib/api/types.js';
import { isActivelyWanted } from '#lib/media/status.js';
import { bySeriesIndex } from './tiles.js';
import { inLibrary } from './want.js';

export interface SeriesGroup {
	id: string;
	name: string;
	books: Book[];
	owned: number;
}

/** An author's books by main series, A to Z, and the ones in no series with owned books first. */
export function byAuthor(books: Book[]): { series: SeriesGroup[]; standalone: Book[] } {
	const groups = new Map<string, SeriesGroup>();
	const standalone: Book[] = [];
	for (const b of books) {
		if (!b.series_id || !b.series_name) {
			standalone.push(b);
			continue;
		}
		const g = groups.get(b.series_id) ?? {
			id: b.series_id,
			name: b.series_name,
			books: [],
			owned: 0
		};
		g.books.push(b);
		if (inLibrary(b)) g.owned++;
		groups.set(b.series_id, g);
	}
	for (const g of groups.values()) g.books.sort(bySeriesIndex);
	return {
		series: [...groups.values()].sort((a, b) => a.name.localeCompare(b.name)),
		standalone: standalone.sort((a, b) => Number(inLibrary(b)) - Number(inLibrary(a)))
	};
}

const FOLDED = 12;
const WORTH_FOLDING = 16;

/** The books a section draws: a long one starts folded, unless that would hide only a few. */
export const shownOf = (books: Book[], open: boolean) =>
	open || books.length <= WORTH_FOLDING ? books : books.slice(0, FOLDED);

const UNDER_WAY = new Set(['downloading', 'ingesting']);

export function wantChoices(b: Book): ('want' | 'skip')[] {
	if (inLibrary(b) || UNDER_WAY.has(b.want_status ?? '')) return [];
	if (b.want_status === 'skipped') return ['want'];
	return isActivelyWanted(b.want_status) ? ['skip'] : ['want', 'skip'];
}
