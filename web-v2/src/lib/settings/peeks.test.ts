import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getIptvProviders } from '#lib/api/iptv.js';
import { getLivetvTuners } from '#lib/api/livetv.js';
import { getVideoMetadataProviders } from '#lib/api/providers.js';
import { getMetadataProviders } from '#lib/api/settings.js';
import { DEFAULT_MENU } from '#lib/shell/menu.js';
import { auth } from '#lib/state/auth.svelte.js';
import { GROUP_STATE, PEEKS } from './peeks.js';

vi.mock('#lib/api/iptv.js');
vi.mock('#lib/api/livetv.js');
vi.mock('#lib/api/providers.js');
vi.mock('#lib/api/settings.js');

const offer = (...ids: string[]) => {
	auth.setMenu({ menu: DEFAULT_MENU.filter((e) => ids.includes(e.id)), menu_ordered: false });
};

beforeEach(() => {
	vi.mocked(getVideoMetadataProviders).mockResolvedValue([
		{ display_name: 'TMDB', enabled: true }
	] as never);
	vi.mocked(getMetadataProviders).mockResolvedValue([
		{ display_name: 'Hardcover', enabled: true },
		{ display_name: 'Google Books', enabled: false }
	] as never);
	vi.mocked(getLivetvTuners).mockResolvedValue({ items: [{}] } as never);
	vi.mocked(getIptvProviders).mockResolvedValue([{}, {}] as never);
});
afterEach(() => {
	auth.setMenu({ menu: DEFAULT_MENU, menu_ordered: false });
	vi.clearAllMocks();
});

describe('a card only talks about sections that are on', () => {
	it.each([
		[['books'], 'Hardcover'],
		[['audiobooks'], 'Hardcover'],
		[['sports'], 'TMDB'],
		[['movies', 'books'], 'TMDB']
	])('details and artwork with %j', async (on, want) => {
		offer(...on);
		expect((await PEEKS.metadata()).text).toBe(want);
	});

	it.each([
		[['livetv'], '1 tuner'],
		[['iptv'], '2 sources'],
		[['livetv', 'iptv'], '1 tuner']
	])('live TV with %j', async (on, want) => {
		offer(...on);
		expect(await GROUP_STATE.livetv({} as never)).toBe(want);
	});
});
