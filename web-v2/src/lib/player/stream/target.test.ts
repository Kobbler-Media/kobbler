import { describe, expect, it } from 'vitest';
import type { DiscoverTitle } from '#lib/library/discoverDetail.js';
import { parsePlayRequest, type PlayRequest } from '../request.js';
import { discoverTarget, libraryTarget } from './target.js';

const req = (kind: string, id: string, qs: string) =>
	parsePlayRequest(kind, id, new URLSearchParams(qs)) as PlayRequest;
const title = {
	title: 'Severance',
	year: 2022,
	identifiers: { tmdb_id: '95396', imdb_id: 'tt11280740' },
	genres: [],
	runtime: 55
} as unknown as DiscoverTitle;

describe('libraryTarget', () => {
	it.each([
		['movie', { mediaType: 'movie', mediaId: 'm1', search: { movie_id: 'm1' } }],
		['episode', { mediaType: 'episode', mediaId: 'm1', search: { episode_id: 'm1' } }],
		['event', { mediaType: 'episode', mediaId: 'm1', search: { episode_id: 'm1' } }]
	])('%s', (kind, want) => {
		expect(libraryTarget(req(kind, 'm1', 'debrid=1'))).toEqual(want);
	});
});

describe('discoverTarget', () => {
	it('searches a Discover episode by the show ids and creates the whole chain on resolve', () => {
		const r = req('episode', '95396', 'discover=tmdb&season=1&episode=3');
		const t = discoverTarget(r, r.debrid!, title);
		expect(t).toMatchObject({
			mediaType: 'episode',
			mediaId: null,
			search: {
				title: 'Severance',
				tmdb_id: 95396,
				imdb_id: 'tt11280740',
				media_type: 'tv',
				season: 1,
				episode: 3
			},
			autoCreate: {
				title: 'Severance',
				provider: 'tmdb',
				provider_id: '95396',
				season_number: 1,
				episode_number: 3
			},
			estimatedDuration: 3300
		});
	});

	it('searches a Discover movie without episode fields', () => {
		const r = req('movie', '438631', 'discover=tmdb');
		const t = discoverTarget(r, r.debrid!, { ...title, title: 'Dune' });
		expect(t.search).toEqual({
			title: 'Dune',
			year: 2022,
			imdb_id: 'tt11280740',
			tmdb_id: 95396,
			media_type: 'movie'
		});
		expect(t.autoCreate).not.toHaveProperty('season_number');
	});
});
