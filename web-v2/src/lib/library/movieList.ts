import type { Movie } from '#lib/api/types.js';
import type { Tile } from '#lib/media/tile.js';
import { route } from '#lib/shell/link.js';
import { dayTag, formatBytes, joinMeta } from '#lib/media/format.js';

export type MovieFilter = 'all' | 'library' | 'wanted';

export const MOVIE_FILTERS: { id: MovieFilter; label: string }[] = [
	{ id: 'all', label: 'All' },
	{ id: 'library', label: 'In library' },
	{ id: 'wanted', label: 'Wanted' }
];

/** Server-side orders; the storage ones mirror StorageSort in crates/db/src/repositories/storage_usage.rs. */
export const MOVIE_SORTS = [
	{ value: 'title', label: 'A to Z' },
	{ value: 'created_at', label: 'Recently added' },
	{ value: 'size_desc', label: 'Largest' },
	{ value: 'size_asc', label: 'Smallest' },
	{ value: 'file_date_desc', label: 'Newest files' },
	{ value: 'file_date_asc', label: 'Oldest files' },
	{ value: 'watched_desc', label: 'Recently watched' },
	{ value: 'watched_asc', label: 'Least recently watched' }
] as const;

export type MovieSort = (typeof MOVIE_SORTS)[number]['value'];

export interface MovieQuery {
	filter: MovieFilter;
	sort: MovieSort;
	q: string;
}

const isFilter = (v: string | null): v is MovieFilter => MOVIE_FILTERS.some((f) => f.id === v);
const isSort = (v: string | null): v is MovieSort => MOVIE_SORTS.some((s) => s.value === v);

export function readMovieQuery(p: URLSearchParams): MovieQuery {
	const filter = p.get('filter');
	const sort = p.get('sort');
	return {
		filter: isFilter(filter) ? filter : 'all',
		sort: isSort(sort) ? sort : 'title',
		q: (p.get('q') ?? '').trim()
	};
}

/** The URL query for a list view, defaults left out so the bare URL is the default view. */
export function movieQueryString(q: MovieQuery): Record<string, string | undefined> {
	return {
		filter: q.filter === 'all' ? undefined : q.filter,
		sort: q.sort === 'title' ? undefined : q.sort,
		q: q.q || undefined
	};
}

export const PAGE_SIZE = 60;

export type MoviePage = {
	cursor?: string;
	direction?: 'forward' | 'backward';
	around?: string;
	around_before?: number;
	limit?: number;
};

export function movieListParams(q: MovieQuery, page: MoviePage = {}) {
	return {
		search: q.q || undefined,
		is_in_library: q.filter === 'library' ? true : undefined,
		want_status: q.filter === 'wanted' ? 'wanted' : undefined,
		sort: q.sort === 'title' ? undefined : q.sort,
		limit: page.limit ?? PAGE_SIZE,
		cursor: page.cursor,
		direction: page.direction,
		around: page.around,
		around_before: page.around_before
	};
}

/** The A to Z bar only makes sense on the unfiltered title order: the server's
 *  letter lookup and `around` windows ignore filters and other sorts. */
export function letterJumpAvailable(q: MovieQuery): boolean {
	return q.filter === 'all' && q.sort === 'title' && !q.q;
}

function shortDate(iso: string, now: Date): string {
	const d = new Date(iso);
	return d.toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'short',
		...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' })
	});
}

/** The one line a card shows under its title for the current order. */
export function sortMeta(m: Movie, sort: MovieSort, now = new Date()): string | undefined {
	switch (sort) {
		case 'title':
			return undefined;
		case 'created_at':
			return `Added ${dayTag(m.created_at, now)}`;
		case 'watched_desc':
		case 'watched_asc':
			if (m.size_bytes == null) return 'No files';
			return m.last_watched ? `Watched ${shortDate(m.last_watched, now)}` : 'Never watched';
		default:
			if (m.size_bytes == null) return 'No files';
			return joinMeta(
				formatBytes(m.size_bytes) || '0 B',
				m.file_date ? shortDate(m.file_date, now) : null
			);
	}
}

export function movieTile(m: Movie, sort: MovieSort, now = new Date()): Tile {
	return {
		key: m.id,
		href: route('/movies/[id]', { id: m.id }),
		title: m.title,
		meta: sortMeta(m, sort, now),
		poster: m.poster_url,
		backdrop: m.backdrop_url,
		progress:
			!m.watched && m.watch_position_seconds && m.runtime
				? Math.min(100, (m.watch_position_seconds / (m.runtime * 60)) * 100)
				: null,
		status: m.is_in_library
			? 'library'
			: m.want_status && m.want_status !== 'none'
				? 'wanted'
				: undefined
	};
}

/** Appends or prepends a page, dropping rows already shown (windows overlap after a letter jump). */
export function mergePage<T extends { id: string }>(
	have: T[],
	page: T[],
	where: 'append' | 'prepend'
): T[] {
	const seen = new Set(have.map((m) => m.id));
	const fresh = page.filter((m) => !seen.has(m.id));
	return where === 'append' ? [...have, ...fresh] : [...fresh, ...have];
}
