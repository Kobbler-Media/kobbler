import { getAuthors, getSeries, getShelves } from '#lib/api/index.js';
import type { AuthorSummary, SeriesSummary, ShelfSummary } from '#lib/api/types.js';
import type { PageRequest } from '#lib/library/list/endless.svelte.js';
import type { ListSpec, ListState } from '#lib/library/list/query.js';
import type { Section } from '#lib/library/list/section.js';
import type { ListResponse } from '#lib/library/list/slice.js';
import { joinMeta } from '#lib/media/format.js';
import type { Tile } from '#lib/media/tile.js';
import { route } from '#lib/shell/link.js';
import { plural } from './collection.js';

const filters = [
	{ id: 'all', label: 'All' },
	{ id: 'wanted', label: 'Wanted' }
];
const sorts = [{ id: 'title', label: 'A to Z' }];

export function collectionParams(s: ListState, page: PageRequest) {
	const { cursor, offset, around_before: _, ...rest } = page;
	const wanting = s.filter === 'wanted' || undefined;
	return {
		...rest,
		format: 'ebook',
		wanting,
		include_no_books: wanting,
		search: s.q || undefined,
		cursor: s.q ? undefined : cursor,
		search_offset: s.q && cursor ? offset : undefined
	};
}

/** These searches are paged by position and send no cursor, so a full page means there may be more. */
export function withSearchCursor<T>(page: ListResponse<T>, s: ListState, limit: number) {
	return s.q ? { ...page, next_cursor: page.items.length >= limit ? 'more' : null } : page;
}

const counts = (x: { book_count: number; wanted_count: number }) =>
	joinMeta(plural(x.book_count, 'book'), x.wanted_count > 0 && `${x.wanted_count} wanted`);

const authorSpec: ListSpec = { path: '/authors', noun: ['author', 'authors'], filters, sorts };
export const authors: Section<AuthorSummary> = {
	spec: authorSpec,
	fetch: async (s, page) =>
		withSearchCursor(await getAuthors(collectionParams(s, page)), s, page.limit),
	tile: (a): Tile => ({
		key: a.id,
		href: route('/authors/[id]', { id: a.id }),
		title: a.name,
		meta: counts(a),
		poster: a.image_url ?? null
	}),
	seeks: (s) => !s.q
};

const seriesSpec: ListSpec = { path: '/series', noun: ['series', 'series'], filters, sorts };
export const series: Section<SeriesSummary> = {
	spec: seriesSpec,
	fetch: async (s, page) =>
		withSearchCursor(await getSeries(collectionParams(s, page)), s, page.limit),
	tile: (x): Tile => ({
		key: x.id,
		href: route('/series/[id]', { id: x.id }),
		title: x.name,
		meta: counts(x),
		poster: x.image_url ?? x.cover_urls[0] ?? null
	}),
	seeks: (s) => !s.q
};

const shelfSpec: ListSpec = {
	path: '/shelves',
	noun: ['shelf', 'shelves'],
	filters: [{ id: 'all', label: 'All' }],
	sorts,
	searchable: false
};
export const shelves: Section<ShelfSummary> = {
	spec: shelfSpec,
	fetch: (_, page) => getShelves(page.cursor, page.limit),
	tile: (x): Tile => ({
		key: x.id,
		href: route('/shelves/[id]', { id: x.id }),
		title: x.name,
		meta: plural(x.book_count, 'book')
	}),
	seeks: () => false
};
