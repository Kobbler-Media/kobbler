import { describe, expect, it } from 'vitest';
import { keepOrDelete, sortMeta, totalSize } from './usage.js';

const now = new Date('2026-12-20T12:00:00Z');
const GB = 1024 ** 3;
const title = {
	created_at: '2026-12-19T10:00:00Z',
	size_bytes: 12 * GB,
	file_date: '2025-03-04T10:00:00Z',
	last_watched: '2026-02-03T10:00:00Z',
	year: 1999
};

describe('sortMeta', () => {
	it.each([
		['title', undefined],
		['next_airing', undefined],
		['year_desc', undefined],
		['rating_desc,title', undefined],
		['size_desc,year_asc', '12 GB · 1999'],
		['created_at,size_desc', 'Added Yesterday · 12 GB'],
		['created_at', 'Added Yesterday'],
		['size_desc', '12 GB'],
		['file_date_asc', '4 Mar 2025'],
		['watched_asc', 'Watched 3 Feb'],
		['watched_asc,size_desc', 'Watched 3 Feb · 12 GB']
	])('%s', (sort, want) => expect(sortMeta(title, sort, 'Watched', now)).toBe(want));
	it.each([
		['size_desc', { created_at: title.created_at }, 'No files'],
		['size_desc,watched_asc', { created_at: title.created_at }, 'No files'],
		['watched_asc', { ...title, last_watched: undefined }, 'Never watched']
	])('%s of an incomplete title', (sort, x, want) =>
		expect(sortMeta(x, sort, 'Watched', now)).toBe(want)
	);
});

describe('keepOrDelete', () => {
	it.each([
		[title, 'Watched', '12 GB · Watched 3 Feb'],
		[{ ...title, last_watched: undefined }, 'Read', '12 GB · Never read'],
		[{ created_at: title.created_at }, 'Watched', 'No files']
	] as const)('%o', (x, verb, want) => expect(keepOrDelete(x, verb, now)).toBe(want));
});

describe('totalSize', () => {
	it('adds up what has files', () => expect(totalSize([title, title, {}])).toBe('24 GB'));
	it('says nothing for none', () => expect(totalSize([{}])).toBeUndefined());
});
