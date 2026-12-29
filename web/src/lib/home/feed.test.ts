import { describe, expect, it, vi } from 'vitest';
import type { DiscoverResponse } from '#lib/api/discover.js';
import { HomeFeed, type FeedDeps } from './feed.svelte.js';

const lists = (title: string) =>
	({
		watch_next: [],
		recently_added: [],
		stremio_continue: [],
		for_you: [],
		read_next: [],
		next_in_series: [],
		recent_ebooks: [],
		recent_audiobooks: [],
		recent_sports: [],
		sections: [{ title, section_key: title, sort_order: 0, items: [] }]
	}) satisfies DiscoverResponse;

const feedOf = (deps: Omit<FeedDeps, 'live'> & Partial<FeedDeps>) =>
	new HomeFeed({ live: async () => null, ...deps });

const shown = (f: HomeFeed) => f.discover?.sections[0].title;

describe('HomeFeed', () => {
	it('never waits for what is coming up', async () => {
		const f = feedOf({ lists: async () => lists('a'), upcoming: () => new Promise(() => {}) });
		await f.open();
		expect([shown(f), f.comingUp]).toEqual(['a', null]);
	});

	it('opens from memory the second time and refreshes behind', async () => {
		let answer = (_: DiscoverResponse) => {};
		const get = vi
			.fn<() => Promise<DiscoverResponse>>()
			.mockResolvedValueOnce(lists('old'))
			.mockImplementationOnce(() => new Promise((r) => (answer = r)));
		const f = feedOf({ lists: get, upcoming: async () => [] });
		await f.open();
		await f.open();
		expect(shown(f)).toBe('old');
		answer(lists('new'));
		await f.refresh();
		expect(shown(f)).toBe('new');
	});

	it('keeps the same object when nothing changed', async () => {
		const f = feedOf({ lists: async () => lists('a'), upcoming: async () => [] });
		await f.open();
		const first = f.discover;
		await f.refresh();
		expect(f.discover).toBe(first);
	});

	it('keeps what it has when a refresh fails, and fails only with nothing to show', async () => {
		const get = vi
			.fn<() => Promise<DiscoverResponse>>()
			.mockResolvedValueOnce(lists('a'))
			.mockRejectedValue(new Error('down'));
		const f = feedOf({ lists: get, upcoming: () => Promise.reject(new Error('down')) });
		await f.open();
		await f.open();
		expect([shown(f), f.comingUp]).toEqual(['a', []]);
		const empty = feedOf({ lists: get, upcoming: async () => [] });
		await expect(empty.open()).rejects.toThrow('down');
	});

	it("drops an answer meant for the last person's session", async () => {
		let answer = (_: DiscoverResponse) => {};
		const f = feedOf({
			lists: () => new Promise((r) => (answer = r)),
			upcoming: async () => []
		});
		const opening = f.open();
		f.clear();
		answer(lists('theirs'));
		await opening;
		expect([f.discover, f.comingUp]).toEqual([null, null]);
	});
});
