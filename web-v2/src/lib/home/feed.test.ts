import { describe, expect, it, vi } from 'vitest';
import type { DiscoverResponse } from '#lib/api/discover.js';
import { HomeFeed } from './feed.svelte.js';

const lists = (title: string) =>
	({
		watch_next: [],
		recently_added: [],
		for_you: [],
		sections: [{ title, section_key: title, sort_order: 0, items: [] }]
	}) satisfies DiscoverResponse;

const shown = (f: HomeFeed) => f.discover?.sections[0].title;

describe('HomeFeed', () => {
	it('never waits for the calendar', async () => {
		const f = new HomeFeed({ lists: async () => lists('a'), week: () => new Promise(() => {}) });
		await f.open();
		expect([shown(f), f.calendar]).toEqual(['a', null]);
	});

	it('opens from memory the second time and refreshes behind', async () => {
		let answer = (_: DiscoverResponse) => {};
		const get = vi
			.fn<() => Promise<DiscoverResponse>>()
			.mockResolvedValueOnce(lists('old'))
			.mockImplementationOnce(() => new Promise((r) => (answer = r)));
		const f = new HomeFeed({ lists: get, week: async () => [] });
		await f.open();
		await f.open();
		expect(shown(f)).toBe('old');
		answer(lists('new'));
		await f.refresh();
		expect(shown(f)).toBe('new');
	});

	it('keeps the same object when nothing changed', async () => {
		const f = new HomeFeed({ lists: async () => lists('a'), week: async () => [] });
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
		const f = new HomeFeed({ lists: get, week: () => Promise.reject(new Error('down')) });
		await f.open();
		await f.open();
		expect([shown(f), f.calendar]).toEqual(['a', []]);
		const empty = new HomeFeed({ lists: get, week: async () => [] });
		await expect(empty.open()).rejects.toThrow('down');
	});

	it("drops an answer meant for the last person's session", async () => {
		let answer = (_: DiscoverResponse) => {};
		const f = new HomeFeed({
			lists: () => new Promise((r) => (answer = r)),
			week: async () => []
		});
		const opening = f.open();
		f.clear();
		answer(lists('theirs'));
		await opening;
		expect([f.discover, f.calendar]).toEqual([null, null]);
	});
});
