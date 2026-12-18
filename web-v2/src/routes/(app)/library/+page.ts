import {
	getBooks,
	getLibraryStats,
	getMovies,
	getSportsLeagues,
	getTvShows,
	listPeople
} from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import type { HubKey } from '#lib/library/hub.js';

// Art is decoration: a tile without it falls back to its tint, so a failed lookup is not an error.
const first = <T>(p: Promise<{ items: T[] }>, pick: (t: T) => string | null | undefined) =>
	p.then((r) => r.items.map(pick).find(Boolean) ?? null).catch(() => null);

export async function load() {
	const [stats, movies, tv, books, sports, people] = await Promise.all([
		must(getLibraryStats()),
		first(
			getMovies({ is_in_library: true, sort: 'created_at', limit: 1 }),
			(m) => m.backdrop_url ?? m.poster_url
		),
		first(getTvShows({ sort: 'created_at', limit: 1 }), (s) => s.backdrop_url ?? s.poster_url),
		first(getBooks({ in_library: true, limit: 12 }), (b) => b.cover_url),
		first(getSportsLeagues({ limit: 1 }), (s) => s.backdrop_url ?? s.poster_url),
		first(listPeople({ limit: 1 }), (p) => p.image_url)
	]);
	const art: Partial<Record<HubKey, string | null>> = { movies, tv, books, sports, people };
	return { stats, art };
}
