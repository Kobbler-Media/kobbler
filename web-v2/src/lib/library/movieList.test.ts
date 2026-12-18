import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));

const {
	readMovieQuery,
	movieQueryString,
	movieListParams,
	letterJumpAvailable,
	sortMeta,
	movieTile,
	mergePage
} = await import('./movieList.js');
import type { Movie } from '#lib/api/types.js';

const movie = (over: Partial<Movie> = {}): Movie =>
	({
		id: 'm1',
		title: 'Shrek',
		poster_url: '/p',
		backdrop_url: '/b',
		is_in_library: true,
		want_status: 'none',
		runtime: 90,
		created_at: '2026-12-16T10:00:00Z',
		...over
	}) as Movie;

describe('readMovieQuery', () => {
	it.each([
		['', { filter: 'all', sort: 'title', q: '' }],
		[
			'filter=wanted&sort=size_desc&q=%20dune%20',
			{ filter: 'wanted', sort: 'size_desc', q: 'dune' }
		],
		['filter=nope&sort=bogus', { filter: 'all', sort: 'title', q: '' }]
	])('%s', (qs, want) => {
		expect(readMovieQuery(new URLSearchParams(qs))).toEqual(want);
	});
});

describe('movieQueryString', () => {
	it('leaves defaults out', () => {
		expect(movieQueryString({ filter: 'all', sort: 'title', q: '' })).toEqual({
			filter: undefined,
			sort: undefined,
			q: undefined
		});
		expect(movieQueryString({ filter: 'library', sort: 'size_asc', q: 'x' })).toEqual({
			filter: 'library',
			sort: 'size_asc',
			q: 'x'
		});
	});
});

describe('movieListParams', () => {
	it.each([
		[
			{ filter: 'all', sort: 'title', q: '' },
			{ sort: undefined, is_in_library: undefined, want_status: undefined, search: undefined }
		],
		[
			{ filter: 'library', sort: 'size_desc', q: '' },
			{ sort: 'size_desc', is_in_library: true }
		],
		[
			{ filter: 'wanted', sort: 'created_at', q: 'dune' },
			{ sort: 'created_at', want_status: 'wanted', search: 'dune' }
		]
	] as const)('sends the sort and filter to the server (%o)', (q, want) => {
		expect(movieListParams(q)).toMatchObject(want);
	});
	it('passes paging through', () => {
		expect(
			movieListParams(
				{ filter: 'all', sort: 'title', q: '' },
				{ cursor: 'c', direction: 'backward' }
			)
		).toMatchObject({ cursor: 'c', direction: 'backward', limit: 60 });
	});
});

describe('letterJumpAvailable', () => {
	it.each([
		[{ filter: 'all', sort: 'title', q: '' }, true],
		[{ filter: 'wanted', sort: 'title', q: '' }, false],
		[{ filter: 'all', sort: 'size_desc', q: '' }, false],
		[{ filter: 'all', sort: 'title', q: 'x' }, false]
	] as const)('%o', (q, want) => expect(letterJumpAvailable(q)).toBe(want));
});

describe('sortMeta', () => {
	const now = new Date('2026-12-17T12:00:00Z');
	it.each([
		['title', movie(), undefined],
		['created_at', movie(), 'Added Yesterday'],
		[
			'size_desc',
			movie({ size_bytes: 7_975_931_690, file_date: '2026-12-08T04:00:00Z' }),
			'7.4 GB · 8 Dec'
		],
		[
			'size_desc',
			movie({ size_bytes: 15 * 1024 ** 2, file_date: '2025-03-01T04:00:00Z' }),
			'15 MB · 1 Mar 2025'
		],
		['size_asc', movie(), 'No files'],
		[
			'watched_desc',
			movie({ size_bytes: 1, last_watched: '2026-12-08T05:00:00Z' }),
			'Watched 8 Dec'
		],
		['watched_asc', movie({ size_bytes: 1 }), 'Never watched']
	] as const)('%s', (sort, m, want) => expect(sortMeta(m, sort, now)).toBe(want));
});

describe('movieTile', () => {
	it.each([
		[movie(), 'library'],
		[movie({ is_in_library: false, want_status: 'wanted' }), 'wanted'],
		[movie({ is_in_library: false, want_status: 'none' }), undefined]
	] as const)('status %#', (m, want) => expect(movieTile(m, 'title').status).toBe(want));
	it('links to the detail page and shows resume progress', () => {
		const t = movieTile(movie({ watch_position_seconds: 2700 }), 'title');
		expect(t.href).toBe('/movies/m1');
		expect(t.progress).toBe(50);
	});
});

describe('mergePage', () => {
	const a = [{ id: '1' }, { id: '2' }];
	it('appends without duplicates', () =>
		expect(mergePage(a, [{ id: '2' }, { id: '3' }], 'append').map((x) => x.id)).toEqual([
			'1',
			'2',
			'3'
		]));
	it('prepends without duplicates', () =>
		expect(mergePage(a, [{ id: '0' }, { id: '1' }], 'prepend').map((x) => x.id)).toEqual([
			'0',
			'1',
			'2'
		]));
});
