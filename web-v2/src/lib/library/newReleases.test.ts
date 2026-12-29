import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));

const { newReleases, releaseParams } = await import('./newReleases.js');
const { readState } = await import('./list/query.js');

const services = [{ id: 8, name: 'Netflix' }];
const both = new Set(['movies', 'tv']);
const set = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

describe('releaseParams', () => {
	const { spec } = newReleases({ genres: [], services }, both);
	const plain = { sort: 'newest', days: '90', min_votes: '10' };
	it.each([
		['', plain],
		['filter=movie&sort=rating', { ...plain, type: 'movie', sort: 'rating' }],
		[
			'days=365&score=7&votes=0&service=8&genre=Horror',
			{ ...plain, days: '365', min_score: '7', min_votes: '0', service: '8', genre: 'Horror' }
		],
		['service=99&score=lots&sort=rating,popular', plain]
	])('%s', (qs, want) =>
		expect(
			set(releaseParams(readState(new URLSearchParams(qs), spec), { limit: 100, cursor: '20.3' }))
		).toEqual({ ...want, limit: 100, cursor: '20.3' })
	);
});

it.each([
	['both', both, ['all', 'movie', 'tv']],
	['films alone', new Set(['movies']), ['all']],
	['shows alone', new Set(['tv']), ['all']]
])('offers a choice of kind with %s in the menu', (_, shown, want) =>
	expect(newReleases({ genres: [], services }, shown).spec.filters.map((f) => f.id)).toEqual(want)
);

it('a card says when it came out and how it is rated, and marks what you have', () => {
	const section = newReleases({ genres: [], services }, both);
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
		'8 Dec',
		7.66,
		'library',
		'discover'
	]);
});
