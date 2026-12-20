import {
	getTvShowAvailableLetters,
	getTvShowFacets,
	getTvShowFirstByLetter,
	getTvShows
} from '#lib/api/index.js';
import type { PaginatedResponse, TvShow } from '#lib/api/types.js';
import { letterOf } from '@koblibs/ui';
import type { PageRequest } from '#lib/library/list/endless.svelte.js';
import type { ListSpec, ListState } from '#lib/library/list/query.js';
import { toGenres, type Section } from '#lib/library/list/section.js';
import { SCREEN_SORTS } from '#lib/library/list/sorts.js';
import { sortMeta } from '#lib/library/list/usage.js';
import { joinMeta } from '#lib/media/format.js';
import { isWanting } from '#lib/media/status.js';
import type { Tile } from '#lib/media/tile.js';
import { TV, type ShowKind } from './kind.js';

const spec: ListSpec = {
	path: '/tv',
	noun: ['show', 'shows'],
	filters: [
		{ id: 'all', label: 'All' },
		{ id: 'library', label: 'In library' },
		{ id: 'wanted', label: 'Wanted' },
		{ id: 'returning', label: 'Returning' },
		{ id: 'ended', label: 'Ended' }
	],
	sorts: [
		{ id: 'title', label: 'A to Z' },
		{ id: 'created_at', label: 'Recently added' },
		{ id: 'next_airing', label: 'Next airing' },
		...SCREEN_SORTS
	],
	genres: true
};

const STATUS: Record<string, string> = { returning: 'continuing', ended: 'ended' };

export function showFilters(s: ListState) {
	return {
		is_in_library: s.filter === 'library' ? true : undefined,
		wanted: s.filter === 'wanted' ? true : undefined,
		status: STATUS[s.filter],
		genre: s.genre || undefined
	};
}

export function showParams(s: ListState, page: PageRequest) {
	const { offset: _, ...rest } = page;
	return {
		...showFilters(s),
		search: s.q || undefined,
		sort: s.sort === 'title' ? undefined : s.sort,
		...rest
	};
}

type Page = ReturnType<typeof showParams>;
type Filters = ReturnType<typeof showFilters>;

/** The library list of one kind of show, from that kind's endpoints. */
export function showSection(
	kind: ShowKind,
	spec: ListSpec,
	from: {
		list: (p: Page) => Promise<PaginatedResponse<TvShow>>;
		letters: (f: Filters) => Promise<string[]>;
		firstByLetter: (letter: string, f: Filters) => Promise<{ id: string } | null>;
	}
): Section<TvShow> {
	return {
		spec,
		fetch: (s, page) => from.list(showParams(s, page)),
		tile: (show, s) => showTile(show, s.sort, kind),
		seeks: (s) => s.sort === 'title' && !s.q,
		letters: {
			available: (s) => from.letters(showFilters(s)),
			first: (s, letter) => from.firstByLetter(letter, showFilters(s)),
			of: (show) => letterOf(show.title, show.sort_title)
		}
	};
}

export const shows: Section<TvShow> = {
	...showSection(TV, spec, {
		list: (p) => getTvShows(p),
		letters: (f) => getTvShowAvailableLetters(f),
		firstByLetter: (letter, f) => getTvShowFirstByLetter(letter, f)
	}),
	genres: async (s) =>
		toGenres((await getTvShowFacets({ ...showFilters(s), search: s.q || undefined })).genres)
};

export function showStatusLabel(
	status: string | null | undefined,
	running = TV.running
): string | undefined {
	switch (status) {
		case 'continuing':
		case 'returning series':
			return running;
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
	show: Pick<TvShow, 'in_library_count' | 'aired_episode_count'>,
	episode = 'episode'
): string | undefined {
	const have = show.in_library_count ?? 0;
	const aired = show.aired_episode_count ?? 0;
	if (!have || !aired || have >= aired) return undefined;
	return `${have} of ${aired} ${episode}s`;
}

export function showStatus(
	show: Pick<TvShow, 'in_library_count' | 'auto_want_mode' | 'streamed_at'>
): Tile['status'] {
	if (show.in_library_count) return 'library';
	return isWanting(show.auto_want_mode) && !show.streamed_at ? 'wanted' : undefined;
}

export function showTile(show: TvShow, sort = 'title', kind = TV, now = new Date()): Tile {
	return {
		key: show.id,
		href: kind.showHref(show.id),
		title: show.title,
		meta:
			sortMeta(show, sort, 'Watched', now) ??
			joinMeta(
				show.year,
				libraryCount(show, kind.episode) ?? showStatusLabel(show.status, kind.running)
			),
		poster: show.poster_url,
		backdrop: show.backdrop_url,
		logo: show.logo_url,
		status: showStatus(show)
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
