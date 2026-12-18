import { afterEach, describe, expect, it, vi } from 'vitest';
import { uploadEpisodeStill, uploadSeasonPoster, uploadTvShowBackdrop, uploadTvShowLogo, uploadTvShowPoster } from './tv.js';

afterEach(() => vi.unstubAllGlobals());

const file = new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' });

describe('image uploads report failures', () => {
	it.each([
		['show poster', () => uploadTvShowPoster('x', file), '/api/v1/admin/tv/shows/x/poster'],
		['show backdrop', () => uploadTvShowBackdrop('x', file), '/api/v1/admin/tv/shows/x/backdrop'],
		['show logo', () => uploadTvShowLogo('x', file), '/api/v1/admin/tv/shows/x/logo'],
		['season poster', () => uploadSeasonPoster('x', file), '/api/v1/admin/tv/seasons/x/poster'],
		['episode still', () => uploadEpisodeStill('x', file), '/api/v1/admin/tv/episodes/x/still']
	])('%s', async (_, run, path) => {
		const fetch = vi.fn(async () => new Response('too big', { status: 413 }));
		vi.stubGlobal('fetch', fetch);
		await expect(run()).rejects.toMatchObject({ status: 413 });
		expect(fetch).toHaveBeenCalledWith(path, expect.objectContaining({ method: 'POST' }));
	});
});
