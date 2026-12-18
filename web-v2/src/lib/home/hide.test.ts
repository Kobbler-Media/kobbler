import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiscoverResponse } from '#lib/api/discover.js';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));

const { forYouTarget, hideTargets, stremioTarget } = await import('./hide.js');
const { HiddenTiles, UNDO_MS } = await import('./hidden.svelte.js');

describe('forYouTarget', () => {
	it.each([
		[
			{ media_type: 'movie', provider: 'tmdb', provider_id: '603' },
			{ kind: 'for-you', title: { media_type: 'movie', tmdb_id: 603 } }
		],
		[
			{ media_type: 'tv', provider: 'tmdb', provider_id: '1399' },
			{ kind: 'for-you', title: { media_type: 'tv', tmdb_id: 1399 } }
		],
		[{ media_type: 'movie', provider: 'trakt', provider_id: '603' }, null],
		[{ media_type: 'tv', provider: 'tmdb', provider_id: 'tt0944947' }, null],
		[{ media_type: 'book', provider: 'tmdb', provider_id: '1' }, null]
	] as const)('%o', (item, want) => expect(forYouTarget(item)).toEqual(want));
});

describe('stremioTarget', () => {
	it('uses the IMDb id and skips items without one', () => {
		expect(stremioTarget({ identifiers: { imdb_id: 'tt1' } })).toEqual({
			kind: 'up-next',
			media_type: 'stremio',
			media_id: 'tt1'
		});
		expect(stremioTarget({ identifiers: {} })).toBeNull();
	});
});

describe('hideTargets', () => {
	it('keys targets by the tiles homeRows draws', async () => {
		const { homeRows } = await import('#lib/media/discover.js');
		const d: DiscoverResponse = {
			watch_next: [
				{
					media_type: 'episode',
					media_id: 'e1',
					title: 'Show',
					subtitle: null,
					image_url: null,
					backdrop_url: null,
					logo_url: null,
					link: '/tv/s1',
					progress_percent: 10,
					position_seconds: 1,
					duration_seconds: 10,
					updated_at: ''
				}
			],
			stremio_continue: [
				{
					provider: 'tmdb',
					provider_id: '5',
					media_type: 'tv',
					title: 'S',
					identifiers: { imdb_id: 'tt5' },
					subtitle: null,
					season: 1,
					episode: 2,
					progress_percent: 5,
					last_watched: ''
				}
			],
			recently_added: [],
			for_you: [
				{
					provider: 'tmdb',
					provider_id: '7',
					media_type: 'movie',
					title: 'F',
					because: [],
					because_items: []
				}
			],
			sections: []
		};
		const targets = hideTargets(d);
		const keys = homeRows(d).flatMap((r) => r.tiles.map((t) => t.key));
		expect(keys.every((k) => targets.has(k))).toBe(true);
		expect([...targets.values()].map((t) => t.kind)).toEqual(['up-next', 'up-next', 'for-you']);
	});
});

describe('HiddenTiles', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	const setup = () => {
		const deps = {
			dismissForYou: vi.fn(async () => {}),
			undismissForYou: vi.fn(async () => {}),
			dismissUpNext: vi.fn(async () => {}),
			toasts: { show: vi.fn(), error: vi.fn() }
		};
		return { deps, h: new HiddenTiles(deps) };
	};
	const undo = (deps: ReturnType<typeof setup>['deps']) =>
		deps.toasts.show.mock.calls.at(-1)![1].action.run();

	it('hides a For you title at once and Undo brings it back', async () => {
		const { deps, h } = setup();
		await h.hide('k', { kind: 'for-you', title: { media_type: 'movie', tmdb_id: 1 } }, 'Dune');
		expect(deps.dismissForYou).toHaveBeenCalledWith({ media_type: 'movie', tmdb_id: 1 });
		expect(h.has('k')).toBe(true);
		undo(deps);
		expect(h.has('k')).toBe(false);
		expect(deps.undismissForYou).toHaveBeenCalledWith({ media_type: 'movie', tmdb_id: 1 });
	});

	it('shows the tile again when hiding fails', async () => {
		const { deps, h } = setup();
		deps.dismissForYou.mockRejectedValueOnce(new Error('500'));
		await h.hide('k', { kind: 'for-you', title: { media_type: 'tv', tmdb_id: 2 } }, 'X');
		expect(h.has('k')).toBe(false);
		expect(deps.toasts.error).toHaveBeenCalled();
	});

	it('holds an Up next removal until Undo has expired', async () => {
		const { deps, h } = setup();
		await h.hide('k', { kind: 'up-next', media_type: 'episode', media_id: 'e1' }, 'Show');
		expect(h.has('k')).toBe(true);
		expect(deps.dismissUpNext).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(UNDO_MS);
		expect(deps.dismissUpNext).toHaveBeenCalledWith('episode', 'e1');
	});

	it('never sends an Up next removal that was undone', async () => {
		const { deps, h } = setup();
		await h.hide('k', { kind: 'up-next', media_type: 'stremio', media_id: 'tt1' }, 'Show');
		undo(deps);
		await vi.advanceTimersByTimeAsync(UNDO_MS * 2);
		expect(deps.dismissUpNext).not.toHaveBeenCalled();
		expect(h.has('k')).toBe(false);
	});
});
