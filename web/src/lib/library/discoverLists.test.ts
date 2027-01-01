import { describe, expect, it, vi } from 'vitest';
import type { DiscoverListFilters } from '#lib/api/discover.js';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));

const { browseSpec, discoverList, filtersFor, listParams, listTitle, narrowed, rowParams } =
	await import('./discoverLists.js');
const { readState, urlQuery } = await import('./list/query.js');
const { filterSections, said } = await import('./list/sections.js');

const services = [{ id: 8, name: 'Netflix' }];
const filters = {
	genres: [],
	services,
	networks: [{ id: 49, name: 'HBO' }],
	studios: [{ id: 41077, name: 'A24' }],
	languages: [
		{ id: 'en', name: 'English' },
		{ id: 'ko', name: 'Korean' }
	],
	default_language: 'en',
	certificates: ['PG', 'R'],
	hides_owned: true
};
const both = new Set(['movies', 'tv']);
const set = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

describe('listParams', () => {
	const { spec } = discoverList('new', filters, both);
	const plain = { sort: 'newest', days: '90', min_votes: '10' };
	it.each([
		['', plain],
		['filter=movie&sort=rating', { ...plain, type: 'movie', sort: 'rating' }],
		[
			'days=365&score=7&votes=0&service=8&genre=Horror',
			{ ...plain, days: '365', min_score: '7', min_votes: '0', service: '8', genre: 'Horror' }
		],
		['service=x&score=lots&sort=rating,popular', plain],
		[
			'service=8,9&keywords=5,6&without_keywords=7&language=ko&runtime_min=60&runtime_max=120&owned=show',
			{
				...plain,
				service: '8,9',
				keywords: '5,6',
				without_keywords: '7',
				language: 'ko',
				runtime_min: '60',
				runtime_max: '120',
				owned: 'show'
			}
		],
		[
			'filter=movie&studio=41077&certificate=R&network=49&status=ended',
			{ ...plain, type: 'movie', studio: '41077', certificate: 'R' }
		],
		[
			'filter=tv&studio=41077&certificate=R&network=49&status=ended',
			{ ...plain, type: 'tv', network: '49', status: 'ended' }
		],
		[
			'from=2020-01-01&to=2020-12-31',
			{ sort: 'newest', min_votes: '10', from: '2020-01-01', to: '2020-12-31' }
		]
	])('%s', (qs, want) =>
		expect(
			set(
				listParams(readState(new URLSearchParams(qs), spec), filters, {
					limit: 100,
					cursor: '20.3'
				})
			)
		).toEqual({ ...want, limit: 100, cursor: '20.3' })
	);
});

it.each([
	['popular', '', { sort: 'popular' }],
	['popular', 'filter=tv&service=8', { sort: 'popular', type: 'tv', service: '8' }],
	['popular', 'sort=newest&days=90&votes=50', { sort: 'newest', days: '90', min_votes: '50' }],
	['upcoming', 'days=30&genre=Horror&sort=rating&score=7', { days: '30', genre: 'Horror' }],
	['trending', '', {}],
	[
		'trending',
		'filter=movie&genre=Horror&score=6',
		{ type: 'movie', genre: 'Horror', min_score: '6' }
	],
	['trending', 'service=8&sort=rating&runtime_min=60', {}],
	['trending', 'window=day&language=ko', { window: 'day', language: 'ko' }]
] as const)('%s opened with "%s"', (name, qs, want) => {
	const { spec } = discoverList(name, filters, both);
	expect(
		set(listParams(readState(new URLSearchParams(qs), spec), filters, { limit: 100 }))
	).toEqual({
		...want,
		limit: 100
	});
});

it.each([
	[true, '', undefined],
	[true, 'owned=show', 'show'],
	[true, 'owned=hide', undefined],
	[false, '', undefined],
	[false, 'owned=hide', 'hide'],
	[false, 'owned=show', undefined]
])('with hiding set to %s, "%s" asks the server for owned %s', (hides_owned, qs, want) => {
	const f = { ...filters, hides_owned };
	for (const spec of [browseSpec(f, both), discoverList('new', f, both).spec])
		expect(narrowed(readState(new URLSearchParams(qs), spec), f).owned).toBe(want);
});

it.each([
	['en', '', undefined, 'English'],
	['en', 'language=any', 'any', 'Any language'],
	['en', 'language=ko', 'ko', 'Korean'],
	['ko', '', undefined, 'Korean'],
	['ko', 'language=en', 'en', 'English'],
	['any', '', undefined, 'Any language'],
	['any', 'language=en', 'en', 'English']
])('with %s as the usual language, "%s" asks for %s', (default_language, qs, want, says) => {
	const f = { ...filters, default_language };
	for (const spec of [browseSpec(f, both), discoverList('trending', f, both).spec]) {
		const s = readState(new URLSearchParams(qs), spec);
		expect(narrowed(s, f).language).toBe(want);
		const heading = filterSections(Object.entries(spec.extras!)).find(
			(h) => h.title === 'Language'
		);
		expect(said(heading!.fields, s.extras)).toBe(says);
	}
});

it.each([
	['', 'en'],
	['genre=Horror&without_keywords=3', 'en'],
	['filter=movie&studio=41077', 'any'],
	['filter=tv&network=49', 'any'],
	['keywords=5', 'any']
])('"%s" is usually in %s', (qs, want) =>
	expect(filtersFor(filters, new URLSearchParams(qs)).default_language).toBe(want)
);

describe('genres that only films or only shows have', () => {
	const f = {
		...filters,
		genres: ['Action', 'History', 'Reality'],
		genre_kinds: { Action: ['movie', 'tv'], History: ['movie'], Reality: ['tv'] }
	} satisfies DiscoverListFilters;
	it.each([
		['', ['Action', 'History', 'Reality']],
		['filter=movie', ['Action', 'History']],
		['filter=tv', ['Action', 'Reality']]
	])('"%s" offers %o', async (qs, want) => {
		const section = discoverList('popular', f, both);
		const genres = await section.genres!(readState(new URLSearchParams(qs), section.spec));
		expect(genres.map((g) => g.name)).toEqual(want);
	});
	it.each([
		['genre=History', 'History'],
		['genre=History&filter=movie', 'History'],
		['genre=History&filter=tv', ''],
		['genre=Unheard&filter=tv', 'Unheard']
	])('"%s" narrows to "%s"', (qs, want) => {
		const spec = browseSpec(f, both);
		const s = readState(new URLSearchParams(qs), spec);
		expect(s.genre).toBe(want);
		expect(urlQuery({ ...s, genre: 'History' }, spec).genre).toBe(
			s.filter === 'tv' ? undefined : 'History'
		);
	});
});

it.each([
	['popular', '', 'Popular movies and shows'],
	['popular', 'filter=movie', 'Popular movies'],
	['popular', 'genre=Comedy', 'Comedy'],
	['popular', 'genre=Comedy&filter=movie', 'Comedy movies'],
	['popular', 'genre=Comedy&filter=tv', 'Comedy shows'],
	['popular', 'filter=tv&network=49', 'HBO'],
	['popular', 'filter=movie&studio=41077', 'A24'],
	['popular', 'filter=tv&network=49&genre=Drama', 'HBO · Drama shows'],
	['popular', 'filter=tv', 'Popular shows'],
	['popular', 'filter=tv&network=1', 'Popular shows'],
	['trending', '', 'Trending movies and shows'],
	['upcoming', 'filter=movie', 'Upcoming movies'],
	['new', '', 'New movies and shows'],
	['new', 'genre=Horror', 'New releases · Horror'],
	['new', 'genre=Horror&filter=movie', 'New releases · Horror movies']
] as const)('%s with "%s" is called %s', (name, qs, want) => {
	const { spec } = discoverList(name, filters, both);
	expect(listTitle(name, readState(new URLSearchParams(qs), spec), filters)).toBe(want);
});

it.each([
	['both', both, ['all', 'movie', 'tv']],
	['films alone', new Set(['movies']), ['all']],
	['shows alone', new Set(['tv']), ['all']]
])('offers a choice of kind with %s in the menu', (_, shown, want) =>
	expect(discoverList('new', filters, shown).spec.filters.map((f) => f.id)).toEqual(want)
);

it('a card says when it came out and how it is rated, and marks what you have', () => {
	const section = discoverList('new', filters, both);
	const tile = section.tile(
		{
			id: 'movie:9',
			provider: 'tmdb',
			provider_id: '9',
			media_type: 'movie',
			title: 'X',
			release_date: '2020-12-08',
			rating: 7.66,
			is_in_library: true
		},
		readState(new URLSearchParams(), section.spec)
	);
	expect([tile.meta, tile.score, tile.status, section.badge]).toEqual([
		'8 Dec 2020',
		7.66,
		'library',
		'discover'
	]);
});

it('a Home row keeps what the list is narrowed by, not whether titles you have are hidden', () => {
	const { spec } = discoverList('popular', filters, both);
	const s = readState(new URLSearchParams('filter=movie&studio=41077&owned=show'), spec);
	expect(rowParams(s, filters)).toEqual({ type: 'movie', sort: 'popular', studio: '41077' });
});

it('the Discover page takes one set of filters and leaves each row its own order', () => {
	const s = readState(
		new URLSearchParams('filter=movie&genre=Horror&score=7&service=8&sort=rating&days=30'),
		browseSpec(filters, both)
	);
	expect(rowParams(s, filters)).toEqual({
		type: 'movie',
		genre: 'Horror',
		min_score: '7',
		service: '8'
	});
});

it('a menu with films alone offers nothing only shows have', () => {
	const { spec } = discoverList('popular', filters, new Set(['movies']));
	expect(Object.keys(spec.extras ?? {})).toEqual(expect.arrayContaining(['studio', 'certificate']));
	expect(Object.keys(spec.extras ?? {})).not.toEqual(expect.arrayContaining(['network']));
	expect(Object.keys(spec.extras ?? {})).not.toEqual(expect.arrayContaining(['status']));
});

it('the page and its lists have their filters in one order', () => {
	const order = (spec: ReturnType<typeof browseSpec>) =>
		filterSections(Object.entries(spec.extras ?? {})).map((s) => s.title);
	expect(order(browseSpec(filters, both))).toEqual(
		order(discoverList('popular', filters, both).spec)
	);
});
