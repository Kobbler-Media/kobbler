import { describe, expect, it, vi } from 'vitest';
import type { VideoTitleDetails } from '#lib/api/types.js';
import {
	findVideoSources,
	linkedIdentifiers,
	providerIdFor,
	videoImages,
	videoValues
} from './video.js';

const details = (over: Partial<VideoTitleDetails> = {}): VideoTitleDetails => ({
	provider: 'tmdb',
	provider_id: '136315',
	title: 'The Bear',
	year: 2022,
	runtime: 30,
	description: 'Carmy comes home.',
	poster_url: 'https://t/p1.jpg',
	backdrop_url: 'https://t/b1.jpg',
	genres: ['Comedy', 'Drama'],
	rating: 8.2,
	rating_count: 900,
	network: 'FX',
	identifiers: { tmdb_id: '136315', imdb_id: 'tt14452776' },
	...over
});

describe('providerIdFor', () => {
	it.each([
		['tmdb', { tmdb_id: 949 }, '949'],
		['omdb', { imdb_id: 'tt0113277' }, 'tt0113277'],
		['tvdb', { tvdb_id: '81189' }, '81189'],
		['tvmaze', { tvmaze_id: 169 }, '169'],
		['tvmaze', { tmdb_id: '1' }, null],
		['tmdb', { tmdb_id: '' }, null]
	])('%s %o', (p, ids, want) => expect(providerIdFor(p, ids)).toBe(want));
});

describe('videoValues', () => {
	it('puts a movie in the shape the edit form uses', () => {
		const v = videoValues('movie', {
			...details(),
			original_title: 'The Bear',
			release_date: '2022-06-23T00:00:00Z',
			content_rating: 'TV-MA',
			logo_url: 'https://t/l.png',
			alternate_titles: ["L'Ours"]
		});
		expect(v).toEqual({
			title: 'The Bear',
			original_title: 'The Bear',
			year: '2022',
			release_date: '2022-06-23',
			runtime: '30',
			content_rating: 'TV-MA',
			genres: ['Comedy', 'Drama'],
			alternate_titles: ["L'Ours"],
			description: 'Carmy comes home.',
			poster: 'https://t/p1.jpg',
			backdrop: 'https://t/b1.jpg',
			logo: 'https://t/l.png'
		});
	});
	it('adds the network and first air date for a show and leaves blanks empty', () => {
		const v = videoValues('tv', details({ runtime: null, first_aired: '2022-06-23' }));
		expect(v).toMatchObject({
			network: 'FX',
			first_aired: '2022-06-23',
			runtime: '',
			logo: null,
			alternate_titles: []
		});
	});
});

describe('videoImages', () => {
	it('lists the main image first, then the others of each kind once', () => {
		const d = details({
			logo_url: 'https://t/l1.png',
			images: [
				{ url: 'https://t/p1.jpg', image_type: 'poster', width: 500, height: 750 },
				{ url: 'https://t/p2.jpg', image_type: 'poster', width: 500, height: 750 },
				{ url: 'https://t/b2.jpg', image_type: 'backdrop', width: 1280, height: 720 },
				{ url: 'https://t/l2.png', image_type: 'logo', width: 400, height: 100 }
			]
		});
		expect(videoImages(d)).toEqual({
			poster: ['https://t/p1.jpg', 'https://t/p2.jpg'],
			backdrop: ['https://t/b1.jpg', 'https://t/b2.jpg'],
			logo: ['https://t/l1.png', 'https://t/l2.png']
		});
	});
});

describe('linkedIdentifiers', () => {
	it('fills ids the title lacks from every linked source without overwriting them', () => {
		const out = linkedIdentifiers({ tmdb_id: '949', imdb_id: 'tt9', kobload_id: 'x' }, [
			{
				provider: 'tmdb',
				provider_id: '949',
				identifiers: { tmdb_id: '949', imdb_id: 'tt1', tvdb_id: '3' }
			},
			{ provider: 'tvmaze', provider_id: '7', identifiers: {} }
		]);
		expect(out).toEqual({
			tmdb_id: '949',
			imdb_id: 'tt9',
			kobload_id: 'x',
			tvdb_id: '3',
			tvmaze_id: '7'
		});
	});
	it('relinks a provider to the match ticked for it', () => {
		const out = linkedIdentifiers({ tmdb_id: '949' }, [
			{ provider: 'tmdb', provider_id: '1', identifiers: { tmdb_id: '1' } }
		]);
		expect(out).toEqual({ tmdb_id: '1' });
	});
	it('is null when nothing new', () => {
		expect(
			linkedIdentifiers({ tmdb_id: '1' }, [
				{ provider: 'tmdb', provider_id: '1', identifiers: { tmdb_id: '1' } }
			])
		).toBeNull();
	});
});

describe('findVideoSources', () => {
	it('uses a stored id, else the top title-search hit for the same year, and lists failures', async () => {
		const get = vi.fn(async (provider: string, id: string) => {
			if (provider === 'omdb') throw new Error('down');
			return details({ provider, provider_id: id });
		});
		const search = vi.fn(async (provider: string) =>
			provider === 'tvmaze'
				? [
						{ external_id: 'old', year: 1990 },
						{ external_id: 'm9', year: 2022 }
					]
				: []
		);
		const out = await findVideoSources(
			{ title: 'The Bear', year: 2022, identifiers: { tmdb_id: 136315, imdb_id: 'tt1' } },
			['tmdb', 'omdb', 'tvmaze', 'tvdb'],
			{ get, search }
		);
		expect(out.found.map((s) => [s.details.provider, s.details.provider_id, s.byTitle])).toEqual([
			['tmdb', '136315', false],
			['tvmaze', 'm9', true]
		]);
		expect(out.failed).toEqual(['omdb']);
		expect(out.missing).toEqual(['tvdb']);
	});
});
