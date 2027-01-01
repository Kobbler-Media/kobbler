import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({ resolve: (id: string) => id }));

const { canNarrow, discoverNarrowed, narrowParams, NO_NARROW } = await import('./narrow.js');
const { browseMatches } = await import('./browse.js');

describe('narrowing a search', () => {
	it.each([
		[NO_NARROW, {}, '/discover'],
		[
			{ genre: 'Horror', score: '7', years: '1990-1999' },
			{ genre: 'Horror', min_score: '7', year_from: '1990', year_to: '1999' },
			'/discover?genre=Horror&score=7&from=1990-01-01&to=1999-12-31'
		],
		[{ ...NO_NARROW, years: '2020-' }, { year_from: '2020' }, '/discover?from=2020-01-01'],
		[{ ...NO_NARROW, years: '-1979' }, { year_to: '1979' }, '/discover?to=1979-12-31']
	])('%j', (n, params, href) => {
		expect(narrowParams(n)).toEqual(params);
		expect(discoverNarrowed(n)).toBe(href);
	});

	it.each([
		['all', false, true],
		['find', false, true],
		['books', false, false],
		['movies', true, false]
	] as const)('in %s, kids %s: %s', (scope, kids, want) =>
		expect(canNarrow(scope, kids)).toBe(want)
	);
});

describe('browseMatches', () => {
	const f = {
		genres: ['Horror', 'Science Fiction'],
		services: [],
		networks: [{ id: 49, name: 'HBO' }],
		studios: [{ id: 41077, name: 'A24' }],
		languages: [],
		default_language: 'en',
		certificates: [],
		hides_owned: true
	};
	const both = new Set(['movies', 'tv']);
	it.each([
		['horr', both, ['/discover/popular?genre=Horror']],
		['fiction', both, ['/discover/popular?genre=Science+Fiction']],
		['hbo', both, ['/discover/popular?filter=tv&network=49']],
		['a24', both, ['/discover/popular?filter=movie&studio=41077']],
		['hbo', new Set(['movies']), []],
		['ho', both, []],
		['the horrors of', both, []]
	])('%s', (q, on, want) => expect(browseMatches(q, f, on).map((r) => r.href)).toEqual(want));
	it('has nothing until the choices have loaded', () =>
		expect(browseMatches('horror', null, both)).toEqual([]));
});
