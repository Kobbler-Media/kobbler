import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
	linkMediaRootFileToEntity: vi.fn(),
	bulkLinkMediaRootFilesToEntity: vi.fn(),
	matchMediaRootToLibrary: vi.fn()
}));
const tv = vi.hoisted(() => ({
	getTvShow: vi.fn(),
	createSeason: vi.fn(),
	createEpisode: vi.fn()
}));
const followLiveJob = vi.hoisted(() => vi.fn());
vi.mock('#lib/api/media-roots.js', () => api);
vi.mock('#lib/api/tv.js', () => tv);
vi.mock('../detail/live.js', () => ({ followLiveJob }));
const { linkEpisodes, linkFiles, matchToLibrary } = await import('./link.js');

const show = { library_id: 'show', title: 'Home Videos', year: null, poster_url: null };

beforeEach(() => {
	vi.resetAllMocks();
	api.linkMediaRootFileToEntity.mockResolvedValue({ status: 'linked' });
	api.bulkLinkMediaRootFilesToEntity.mockImplementation(async (ids: string[]) => ({
		linked: ids.length
	}));
	tv.getTvShow.mockResolvedValue({
		seasons: [
			{
				id: 's1',
				season_sort_order: 1,
				episodes: [
					{ id: 's1e1', episode_sort_order: 1 },
					{ id: 's1e2', episode_sort_order: 2 }
				]
			}
		]
	});
	tv.createSeason.mockResolvedValue({ id: 'new-season' });
	tv.createEpisode.mockImplementation(
		async (season: string, e: { episode_sort_order: number }) => ({
			id: `${season}-${e.episode_sort_order}`
		})
	);
});

describe('linkFiles', () => {
	it.each([
		['movie', 'movie'],
		['book', 'book'],
		['audiobook', 'book']
	] as const)('one file in a %s folder', async (type, entity) => {
		expect(await linkFiles(['a'], type, show)).toBe('Home Videos: added 1 file');
		expect(api.linkMediaRootFileToEntity).toHaveBeenCalledWith('a', {
			entity_type: entity,
			entity_id: 'show'
		});
	});

	it('several files at once', async () => {
		expect(await linkFiles(['a', 'b'], 'movie', show)).toBe('Home Videos: added 2 files');
		expect(api.bulkLinkMediaRootFilesToEntity).toHaveBeenCalledWith(['a', 'b'], 'movie', 'show');
	});

	it('says how many the server left out', async () => {
		api.bulkLinkMediaRootFilesToEntity.mockResolvedValue({ linked: 1 });
		expect(await linkFiles(['a', 'b', 'c'], 'movie', show)).toBe(
			'Home Videos: added 1 file. 2 files could not be added.'
		);
	});

	it('fails when the server took none', async () => {
		api.bulkLinkMediaRootFilesToEntity.mockResolvedValue({ linked: 0 });
		await expect(linkFiles(['a', 'b'], 'movie', show)).rejects.toThrow('None of the files');
	});
});

describe('linkEpisodes', () => {
	it('links each file to its own episode, versions together', async () => {
		expect(
			await linkEpisodes(show, [
				{ file_id: 'a', season: 1, episodes: [1] },
				{ file_id: 'b', season: 1, episodes: [2] },
				{ file_id: 'c', season: 1, episodes: [2] }
			])
		).toBe('Home Videos: added 3 files');
		expect(api.linkMediaRootFileToEntity.mock.calls).toEqual([
			['a', { entity_type: 'tv_episode', entity_id: 's1e1' }]
		]);
		expect(api.bulkLinkMediaRootFilesToEntity.mock.calls).toEqual([
			[['b', 'c'], 'tv_episode', 's1e2']
		]);
		expect(tv.createSeason).not.toHaveBeenCalled();
		expect(tv.createEpisode).not.toHaveBeenCalled();
	});

	it('makes the seasons and episodes the show lacks, once each', async () => {
		await linkEpisodes(show, [
			{ file_id: 'a', season: 1, episodes: [3] },
			{ file_id: 'b', season: 0, episodes: [1] },
			{ file_id: 'c', season: 0, episodes: [2] }
		]);
		expect(tv.createSeason.mock.calls).toEqual([
			['show', { season_identifier: '0', season_sort_order: 0, is_special: true }]
		]);
		expect(tv.createEpisode.mock.calls).toEqual([
			['s1', { episode_identifier: '3', episode_sort_order: 3 }],
			['new-season', { episode_identifier: '1', episode_sort_order: 1 }],
			['new-season', { episode_identifier: '2', episode_sort_order: 2 }]
		]);
	});

	it('keeps going past a file that fails, and reports it', async () => {
		api.linkMediaRootFileToEntity.mockRejectedValueOnce(new Error('gone'));
		const two = [
			{ file_id: 'a', season: 1, episodes: [1] },
			{ file_id: 'b', season: 1, episodes: [2] }
		];
		expect(await linkEpisodes(show, two)).toBe(
			'Home Videos: added 1 file. 1 file could not be added.'
		);
		api.linkMediaRootFileToEntity.mockRejectedValue(new Error('gone'));
		await expect(linkEpisodes(show, two)).rejects.toThrow('gone');
	});
});

describe('matchToLibrary', () => {
	it('says so when no file belongs to a title in the library', async () => {
		api.matchMediaRootToLibrary.mockResolvedValue({ file_count: 0 });
		expect(await matchToLibrary('r')).toMatch(/^No waiting file/);
		expect(followLiveJob).not.toHaveBeenCalled();
	});

	it('reports what the job did', async () => {
		api.matchMediaRootToLibrary.mockResolvedValue({ job_id: 'j', file_count: 3 });
		followLiveJob.mockResolvedValue({ status: 'completed', result: { resolved: 2, failed: 1 } });
		expect(await matchToLibrary('r')).toBe('Added 2 files to the library, 1 file failed.');
	});

	it('fails with the job', async () => {
		api.matchMediaRootToLibrary.mockResolvedValue({ job_id: 'j', file_count: 3 });
		followLiveJob.mockResolvedValue({ status: 'failed', error: 'no database' });
		await expect(matchToLibrary('r')).rejects.toThrow('no database');
	});
});
