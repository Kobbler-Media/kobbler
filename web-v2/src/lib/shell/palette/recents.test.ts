import { describe, expect, it } from 'vitest';
import { addRecent, parseRecents } from './recents.js';
import type { ResultItem } from './results.js';

const item = (n: number): ResultItem => ({
	key: `movie:${n}`,
	kind: 'Movie',
	title: `M${n}`,
	href: `/movies/${n}`,
	status: 'library'
});

describe('addRecent', () => {
	it('moves a repeat to the front, drops the oldest and forgets the status', () => {
		let list: ResultItem[] = [];
		for (const n of [1, 2, 3, 4, 5, 6, 7, 3]) list = addRecent(list, item(n));
		expect(list.map((i) => i.title)).toEqual(['M3', 'M7', 'M6', 'M5', 'M4', 'M2']);
		expect(list[0]).not.toHaveProperty('status');
	});
});

describe('parseRecents', () => {
	it.each([
		[null, 0],
		['junk', 0],
		['{"a":1}', 0],
		[JSON.stringify([item(1), { title: 'no link' }, null]), 1]
	])('%s', (raw, n) => expect(parseRecents(raw)).toHaveLength(n));
});
