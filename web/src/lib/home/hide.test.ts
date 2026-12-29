import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiscoverResponse } from '#lib/api/discover.js';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));

const { forYouTarget, hiddenMessage, hideLabel, hideTargets } = await import('./hide.js');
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
					updated_at: '',
					is_in_library: true
				}
			],
			recently_added: [],
			stremio_continue: [
				{
					provider: 'tmdb',
					provider_id: '7',
					media_type: 'movie',
					title: 'F',
					identifiers: { imdb_id: 'tt7' },
					subtitle: null,
					progress_percent: 40
				}
			],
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
			sections: [],
			read_next: [],
			next_in_series: [],
			recent_ebooks: [],
			recent_audiobooks: [],
			recent_sports: []
		};
		const targets = hideTargets(d);
		const keys = homeRows(d).flatMap((r) => r.tiles.map((t) => t.key));
		expect(keys.every((k) => targets.has(k))).toBe(true);
		expect([...targets.values()]).toEqual([
			{ kind: 'up-next', media_type: 'episode', media_id: 'e1' },
			{ kind: 'up-next', media_type: 'stremio', media_id: 'tt7' },
			{ kind: 'for-you', title: { media_type: 'movie', tmdb_id: 7 } }
		]);
	});
});

describe('what hiding is called', () => {
	it.each([
		['episode', 'Up next'],
		['stremio', 'Continue watching']
	] as const)('%s leaves %s', (media_type, list) => {
		const target = { kind: 'up-next', media_type, media_id: 'x' } as const;
		expect(hideLabel(target, 'Show')).toBe(`Remove Show from ${list}`);
		expect(hiddenMessage(target, 'Show')).toBe(`Show removed from ${list}`);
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
		await h.hide(
			'k',
			{ kind: 'for-you', title: { media_type: 'movie', tmdb_id: 1 } },
			'Dune',
			async () => {}
		);
		expect(deps.dismissForYou).toHaveBeenCalledWith({ media_type: 'movie', tmdb_id: 1 });
		expect(h.has('k')).toBe(true);
		undo(deps);
		expect(h.has('k')).toBe(false);
		expect(deps.undismissForYou).toHaveBeenCalledWith({ media_type: 'movie', tmdb_id: 1 });
	});

	it('shows the tile again when hiding fails', async () => {
		const { deps, h } = setup();
		deps.dismissForYou.mockRejectedValueOnce(new Error('500'));
		await h.hide(
			'k',
			{ kind: 'for-you', title: { media_type: 'tv', tmdb_id: 2 } },
			'X',
			async () => {}
		);
		expect(h.has('k')).toBe(false);
		expect(deps.toasts.error).toHaveBeenCalled();
	});

	it('holds an Up next removal until Undo has expired', async () => {
		const { deps, h } = setup();
		const sent = vi.fn(async () => {});
		await h.hide('k', { kind: 'up-next', media_type: 'episode', media_id: 'e1' }, 'Show', sent);
		expect(h.has('k')).toBe(true);
		expect(deps.dismissUpNext).not.toHaveBeenCalled();
		expect(sent).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(UNDO_MS);
		expect(deps.dismissUpNext).toHaveBeenCalledWith('episode', 'e1');
		expect(sent).toHaveBeenCalledOnce();
	});

	it('stops hiding a removed title once the lists are fresh, so adding it again shows it', async () => {
		const { h } = setup();
		let fresh = () => {};
		const sent = () => new Promise<void>((r) => (fresh = r));
		await h.hide('k', { kind: 'up-next', media_type: 'episode', media_id: 'e1' }, 'Show', sent);
		await vi.advanceTimersByTimeAsync(UNDO_MS);
		expect(h.has('k')).toBe(true);
		fresh();
		await vi.advanceTimersByTimeAsync(0);
		expect(h.has('k')).toBe(false);
	});

	it('never sends an Up next removal that was undone', async () => {
		const { deps, h } = setup();
		await h.hide(
			'k',
			{ kind: 'up-next', media_type: 'movie', media_id: 'm1' },
			'Show',
			async () => {}
		);
		undo(deps);
		await vi.advanceTimersByTimeAsync(UNDO_MS * 2);
		expect(deps.dismissUpNext).not.toHaveBeenCalled();
		expect(h.has('k')).toBe(false);
	});
});
