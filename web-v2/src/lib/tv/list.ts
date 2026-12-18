import type { TvShow } from '#lib/api/types.js';
import type { Tile } from '#lib/media/tile.js';
import { joinMeta } from '#lib/media/format.js';
import { route } from '#lib/shell/link.js';
import { isWanting } from '#lib/media/status.js';

export const FILTERS = [
	{ id: 'all', label: 'All' },
	{ id: 'wanting', label: 'Wanting' },
	{ id: 'returning', label: 'Returning' },
	{ id: 'ended', label: 'Ended' }
] as const;
export type Filter = (typeof FILTERS)[number]['id'];

export const SORTS = [
	{ id: 'title', label: 'A to Z', manage: false },
	{ id: 'created_at', label: 'Recently added', manage: false },
	{ id: 'next_airing', label: 'Next airing', manage: false },
	{ id: 'watched_desc', label: 'Recently watched', manage: false },
	{ id: 'watched_asc', label: 'Least recently watched', manage: false },
	{ id: 'size_desc', label: 'Largest on disk', manage: true },
	{ id: 'size_asc', label: 'Smallest on disk', manage: true },
	{ id: 'file_date_desc', label: 'Newest files', manage: true },
	{ id: 'file_date_asc', label: 'Oldest files', manage: true }
] as const;
export type Sort = (typeof SORTS)[number]['id'];

export interface ListState {
	filter: Filter;
	sort: Sort;
	q: string;
	genre: string;
}

export function parseListState(p: URLSearchParams): ListState {
	const filter = FILTERS.find((f) => f.id === p.get('filter'))?.id ?? 'all';
	const sort = SORTS.find((s) => s.id === p.get('sort'))?.id ?? 'title';
	return { filter, sort, q: p.get('q')?.trim() ?? '', genre: p.get('genre') ?? '' };
}

/** URL query for a list state; defaults are left out so /tv stays bare. */
export function listQuery(s: ListState): Record<string, string | undefined> {
	return {
		filter: s.filter === 'all' ? undefined : s.filter,
		sort: s.sort === 'title' ? undefined : s.sort,
		q: s.q || undefined,
		genre: s.genre || undefined
	};
}

export function apiFilters(s: ListState): {
	wanting?: boolean;
	status?: string;
	search?: string;
	genre?: string;
} {
	return {
		wanting: s.filter === 'wanting' ? true : undefined,
		status: s.filter === 'returning' ? 'continuing' : s.filter === 'ended' ? 'ended' : undefined,
		search: s.q || undefined,
		genre: s.genre || undefined
	};
}

export function apiParams(
	s: ListState,
	page: { cursor?: string; backward?: boolean; around?: string; limit?: number } = {}
) {
	return {
		...apiFilters(s),
		sort: s.sort === 'title' ? undefined : s.sort,
		cursor: page.cursor,
		direction: page.cursor ? (page.backward ? 'backward' : 'forward') : undefined,
		around: page.around,
		around_before: page.around ? 0 : undefined,
		limit: page.limit ?? 60
	};
}

/** Letter jumps use the backend's `around` window, which is always title-ordered. */
export function canJump(s: ListState): boolean {
	return s.sort === 'title' && !s.q;
}

export function showStatusLabel(status: string | null | undefined): string | undefined {
	switch (status) {
		case 'continuing':
		case 'returning series':
			return 'Returning';
		case 'ended':
			return 'Ended';
		case 'canceled':
		case 'cancelled':
			return 'Canceled';
		case 'upcoming':
		case 'planned':
		case 'in production':
			return 'Upcoming';
		default:
			return undefined;
	}
}

/** "12 of 54 episodes" when part of a show is on disk; nothing when all or none is. */
export function libraryCount(
	show: Pick<TvShow, 'in_library_count' | 'aired_episode_count'>
): string | undefined {
	const have = show.in_library_count ?? 0;
	const aired = show.aired_episode_count ?? 0;
	if (!have || !aired || have >= aired) return undefined;
	return `${have} of ${aired} episodes`;
}

export function showTile(show: TvShow): Tile {
	const have = show.in_library_count ?? 0;
	return {
		key: show.id,
		href: route('/tv/[id]', { id: show.id }),
		title: show.title,
		meta: joinMeta(show.year, libraryCount(show) ?? showStatusLabel(show.status)),
		poster: show.poster_url,
		backdrop: show.backdrop_url,
		logo: show.logo_url,
		status: have > 0 ? 'library' : isWanting(show.auto_want_mode) ? 'wanted' : undefined
	};
}

/** "2001–2010" for a finished show, "2019–" for a running one, else the start year. */
export function yearSpan(
	show: Pick<TvShow, 'year' | 'first_aired' | 'last_aired' | 'status'>
): string | undefined {
	const from = show.first_aired ? Number(show.first_aired.slice(0, 4)) : show.year;
	if (!from) return undefined;
	const label = showStatusLabel(show.status);
	if (label === 'Returning') return `${from}–`;
	const to = show.last_aired ? Number(show.last_aired.slice(0, 4)) : null;
	return to && to !== from && (label === 'Ended' || label === 'Canceled')
		? `${from}–${to}`
		: String(from);
}

/** Merge a fetched page into the list without duplicates (a show can shift pages between fetches). */
export function appendUnique<T extends { id: string }>(list: T[], more: T[]): T[] {
	const seen = new Set(list.map((x) => x.id));
	return [...list, ...more.filter((x) => !seen.has(x.id))];
}
