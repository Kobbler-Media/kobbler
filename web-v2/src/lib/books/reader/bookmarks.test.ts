import { describe, expect, it } from 'vitest';
import { loadBookmarks, saveBookmarks, toggleBookmark, type Bookmark } from './bookmarks.js';

const mk = (cfi: string, percent: number): Bookmark => ({
	cfi,
	label: 'Ch',
	percent,
	created: '2026-12-17T00:00:00Z'
});
const store = () => {
	const m = new Map<string, string>();
	return {
		getItem: (k: string) => m.get(k) ?? null,
		setItem: (k: string, v: string) => void m.set(k, v),
		removeItem: (k: string) => void m.delete(k),
		m
	};
};

describe('toggleBookmark', () => {
	it('adds in book order and removes an existing mark', () => {
		let list = toggleBookmark([], mk('b', 50));
		list = toggleBookmark(list, mk('a', 10));
		expect(list.map((b) => b.cfi)).toEqual(['a', 'b']);
		expect(toggleBookmark(list, mk('a', 10)).map((b) => b.cfi)).toEqual(['b']);
	});
});

describe('storage', () => {
	it('round-trips per book and clears when empty', () => {
		const s = store();
		saveBookmarks('b1', [mk('x', 1)], s);
		expect(loadBookmarks('b1', s)).toEqual([mk('x', 1)]);
		expect(loadBookmarks('b2', s)).toEqual([]);
		saveBookmarks('b1', [], s);
		expect(s.m.size).toBe(0);
	});
	it('drops junk', () => {
		const s = store();
		s.setItem('kobbler-reader-bookmarks-b1', '[{"cfi":1},{"cfi":"ok","percent":2}]');
		expect(loadBookmarks('b1', s).map((b) => b.cfi)).toEqual(['ok']);
		s.setItem('kobbler-reader-bookmarks-b1', 'nope');
		expect(loadBookmarks('b1', s)).toEqual([]);
	});
});
