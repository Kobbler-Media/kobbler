import {
	getMovieAvailableLetters,
	getMovieFacets,
	getMovieFirstByLetter,
	getMovies
} from '#lib/api/index.js';
import type { Movie } from '#lib/api/types.js';
import type { Tile } from '#lib/media/tile.js';
import { letterOf } from '@koblibs/ui';
import { joinMeta } from '#lib/media/format.js';
import { isActivelyWanted } from '#lib/media/status.js';
import { route } from '#lib/shell/link.js';
import type { PageRequest } from './list/endless.svelte.js';
import type { ListSpec, ListState } from './list/query.js';
import { toGenres, type Section } from './list/section.js';
import { SCREEN_SORTS } from './list/sorts.js';
import { sortMeta } from './list/usage.js';

const spec: ListSpec = {
	path: '/movies',
	noun: ['movie', 'movies'],
	filters: [
		{ id: 'all', label: 'All' },
		{ id: 'library', label: 'In library' },
		{ id: 'wanted', label: 'Wanted' }
	],
	sorts: [
		{ id: 'title', label: 'A to Z' },
		{ id: 'created_at', label: 'Recently added' },
		...SCREEN_SORTS
	],
	genres: true
};

export function movieFilters(s: ListState) {
	return {
		is_in_library: s.filter === 'library' ? true : undefined,
		wanted: s.filter === 'wanted' ? true : undefined,
		genre: s.genre || undefined
	};
}

export function movieParams(s: ListState, page: PageRequest) {
	const { offset: _, ...rest } = page;
	return {
		...movieFilters(s),
		search: s.q || undefined,
		sort: s.sort === 'title' ? undefined : s.sort,
		...rest
	};
}

/** Something that can be streamed or is on disk needs no mark, whatever is still being looked for. */
export function movieStatus(
	m: Pick<Movie, 'is_in_library' | 'want_status' | 'streamed_at'>
): Tile['status'] {
	if (m.is_in_library) return 'library';
	return isActivelyWanted(m.want_status) && !m.streamed_at ? 'wanted' : undefined;
}

export function movieTile(m: Movie, sort: string, now = new Date()): Tile {
	return {
		key: m.id,
		href: route('/movies/[id]', { id: m.id }),
		title: m.title,
		meta: sortMeta(m, sort, 'Watched', now) ?? joinMeta(m.year),
		poster: m.poster_url,
		backdrop: m.backdrop_url,
		progress:
			!m.watched && m.watch_position_seconds && m.runtime
				? Math.min(100, (m.watch_position_seconds / (m.runtime * 60)) * 100)
				: null,
		status: movieStatus(m)
	};
}

export const movies: Section<Movie> = {
	spec,
	fetch: (s, page) => getMovies(movieParams(s, page)),
	tile: (m, s) => movieTile(m, s.sort),
	seeks: (s) => s.sort === 'title' && !s.q,
	letters: {
		available: (s) => getMovieAvailableLetters(movieFilters(s)),
		first: (s, letter) => getMovieFirstByLetter(letter, movieFilters(s)),
		of: (m) => letterOf(m.title, m.sort_title)
	},
	genres: async (s) =>
		toGenres((await getMovieFacets({ ...movieFilters(s), search: s.q || undefined })).genres)
};
