import { describe, expect, it } from 'vitest';
import { itemsOf } from './bundle.js';
import { programme } from './fixtures.js';
import { isKind, readKind } from './kinds.js';

const item = (...genres: string[]) => itemsOf([programme({ genres })])[0];

describe('isKind', () => {
	it.each([
		['', [], true],
		['movies', ['Movies', 'Comedy'], true],
		['movies', ['Movie'], true],
		['comedy', ['Movies', 'Comedy'], true],
		['news', ['News & Current Affairs'], true],
		['sports', ['Sport'], true],
		['drama', ['Comedy'], false],
		['drama', [], false]
	] as const)('%s in %j', (kind, genres, want) => {
		expect(isKind(item(...genres), kind)).toBe(want);
	});
	it('takes a run of short shows when any of them fits', () => {
		const run = itemsOf([
			programme({ start: 0, end: 300_000 }),
			programme({ start: 300_000, end: 600_000, genres: ['News'] })
		])[0];
		expect(isKind(run, 'news')).toBe(true);
	});
});

describe('readKind', () => {
	it.each([
		['movies', 'movies'],
		['nope', ''],
		[null, '']
	])('%s', (asked, want) => expect(readKind(asked)).toBe(want));
});
