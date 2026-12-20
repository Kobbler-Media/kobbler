import { describe, expect, it, vi } from 'vitest';
import {
	episodePlace,
	episodeQuery,
	episodeValues,
	findEpisodeSources,
	matchesQuery
} from './episode.js';

const ep = (n: number, title = `T${n}`) => ({
	episode_number: n,
	title,
	air_date: '2020-01-02T00:00:00Z',
	runtime: 42,
	still_url: `/s${n}`,
	description: null
});

describe('episodePlace', () => {
	it.each([
		['2', false, '5', { season: 2, episode: 5 }],
		['Extras', true, '1', { season: 0, episode: 1 }],
		['2024', false, '12a', null]
	])('season %s special %s episode %s', (s, is_special, e, want) => {
		expect(episodePlace({ season_identifier: s, is_special }, { episode_identifier: e })).toEqual(
			want
		);
	});
});

it('reads a provider record as form values', () => {
	expect(episodeValues(ep(1))).toEqual({
		title: 'T1',
		air_date: '2020-01-02',
		runtime: '42',
		description: '',
		still: '/s1'
	});
});

describe('findEpisodeSources', () => {
	const show = { title: 'Show', year: 2020, identifiers: { tmdb_id: '77' } };
	const place = { season: 2, episode: 3 };
	it('uses the show id a source already has, and searches the rest by title', async () => {
		const api = {
			season: vi.fn(async () => [ep(2), ep(3)]),
			search: vi.fn(async () => [
				{ external_id: 'old', year: 1990 },
				{ external_id: 'x9', year: 2020 }
			])
		};
		const r = await findEpisodeSources(show, place, ['tmdb', 'tvmaze'], api);
		expect(r.found.map((f) => [f.provider, f.showId, f.byTitle, f.episode.title])).toEqual([
			['tmdb', '77', false, 'T3'],
			['tvmaze', 'x9', true, 'T3']
		]);
		expect(api.season).toHaveBeenCalledWith('tmdb', '77', 2);
		expect(api.search).toHaveBeenCalledTimes(1);
	});
	it('keeps a source that is down apart from one without the episode', async () => {
		const api = {
			season: async (p: string) => {
				if (p === 'tmdb') throw new Error('down');
				return [ep(1)];
			},
			search: async () => [{ external_id: 'x', year: null }]
		};
		const r = await findEpisodeSources(show, place, ['tmdb', 'tvmaze'], api);
		expect(r).toEqual({ found: [], failed: ['tmdb'], missing: ['tvmaze'] });
	});
});

describe('looking for another episode', () => {
	it.each([
		['S3 E4', { season: 3, text: '#4' }],
		['3x04', { season: 3, text: '#4' }],
		['s3', { season: 3, text: '' }],
		[' Pilot ', { season: 1, text: 'pilot' }]
	])('%s', (q, want) => expect(episodeQuery(q, 1)).toEqual(want));
	it.each([
		['#4', 4, true],
		['#4', 5, false],
		['t5', 5, true],
		['', 5, true]
	])('%s against episode %i', (text, n, want) => expect(matchesQuery(ep(n), text)).toBe(want));
});
