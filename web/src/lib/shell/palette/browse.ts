import { browseTiles, type BrowseTile } from '#lib/media/browse.js';
import type { DiscoverListFilters } from '#lib/api/discover.js';
import type { Shown } from '#lib/shell/menu.js';
import { titleMatches } from './results.js';

const LIMIT = 4;

/** Genres, networks and studios by what was typed, to browse instead of searching for a title. */
export function browseMatches(q: string, f: DiscoverListFilters | null, on: Shown): BrowseTile[] {
	if (!f || q.length < 3) return [];
	const { genres, networks, studios } = browseTiles(f, on);
	return [...genres, ...networks, ...studios]
		.filter((t) => titleMatches(t.name, q))
		.slice(0, LIMIT);
}
