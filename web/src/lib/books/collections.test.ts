import { describe, expect, it } from 'vitest';
import { readState } from '#lib/library/list/query.js';
import { authors, collectionParams, withSearchCursor } from './collections.js';

const set = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const read = (qs: string) => readState(new URLSearchParams(qs), authors.spec);

describe('collectionParams', () => {
	it.each([
		['', { limit: 100, cursor: 'c', offset: 100 }, { cursor: 'c' }],
		['filter=wanted', { limit: 100 }, { wanting: true, include_no_books: true }],
		['q=le', { limit: 100 }, { search: 'le' }],
		['q=le', { limit: 100, cursor: 'more', offset: 100 }, { search: 'le', search_offset: 100 }]
	])('%s %o', (qs, page, want) =>
		expect(set(collectionParams(read(qs), page))).toEqual({ limit: 100, format: 'ebook', ...want })
	);
});

describe('withSearchCursor', () => {
	const page = (n: number) => ({ items: Array(n).fill(0), next_cursor: null });
	it.each([
		['a full page of a search may have more', 'q=a', 3, 'more'],
		['a short one is the last', 'q=a', 2, null],
		['a list keeps its own cursor', '', 3, null]
	])('%s', (_, qs, n, want) =>
		expect(withSearchCursor(page(n), read(qs), 3).next_cursor).toBe(want)
	);
});
