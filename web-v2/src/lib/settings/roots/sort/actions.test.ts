import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
	bulkDeleteMediaRootFiles: vi.fn(),
	bulkIgnoreMediaRootFiles: vi.fn(),
	bulkManualResolveMediaRootFiles: vi.fn(async () => ({ job_id: 'match' })),
	bulkMoveMediaRootFiles: vi.fn(),
	bulkRematchMediaRootFiles: vi.fn(),
	bulkResolveMediaRootFiles: vi.fn(async () => ({ job_id: 'add' })),
	placeEpisodes: vi.fn(async () => ({ placed: 2 })),
	resolveMediaRootFileMatch: vi.fn(async () => ({ status: 'confirmed' }))
}));
vi.mock('#lib/api/media-roots.js', () => api);
vi.mock('../detail/live.js', () => ({
	followLiveJob: async (id: string) => ({
		status: 'completed',
		result: id === 'add' ? { resolved: 2 } : { reviewed: 2 }
	})
}));
const { addAs, addEpisodes, addTitles } = await import('./actions.js');

const scrubs = { provider: 'tmdb', provider_id: '4556', title: 'Scrubs' };
const placed = [
	{ file_id: 'a', season: 1, episodes: [1] },
	{ file_id: 'b', season: 1, episodes: [2] }
];

beforeEach(() => vi.clearAllMocks());

describe('saying what files are', () => {
	it.each([
		['one file', () => addAs(['a'], scrubs, false), () => addAs(['a'], scrubs, true)],
		[
			'several files',
			() => addAs(['a', 'b'], scrubs, false),
			() => addAs(['a', 'b'], scrubs, true)
		],
		[
			'several films',
			() => addTitles([{ ids: ['a', 'b'], as: scrubs }], false, () => {}),
			() => addTitles([{ ids: ['a', 'b'], as: scrubs }], true, () => {})
		],
		['episodes', () => addEpisodes(scrubs, placed, false), () => addEpisodes(scrubs, placed, true)]
	])('%s: added only where the folder adds on its own', async (_, waits, adds) => {
		expect(await waits()).toMatch(/ready to add/i);
		expect(api.bulkResolveMediaRootFiles).not.toHaveBeenCalled();
		expect(await adds()).toMatch(/added/i);
		expect(api.bulkResolveMediaRootFiles).toHaveBeenCalledOnce();
	});
});
