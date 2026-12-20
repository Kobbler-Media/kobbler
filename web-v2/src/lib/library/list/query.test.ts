import { describe, expect, it } from 'vitest';
import {
	isDefault,
	isFiltered,
	narrowedBy,
	readState,
	urlQuery,
	viewKey,
	type ListSpec
} from './query.js';
import { STORAGE_SORTS } from './sorts.js';

const spec: ListSpec = {
	path: '/books',
	noun: ['book', 'books'],
	filters: [
		{ id: 'all', label: 'All' },
		{ id: 'wanted', label: 'Wanted' }
	],
	sorts: [{ id: 'title', label: 'A to Z' }, ...STORAGE_SORTS],
	genres: true,
	extras: {
		format: {
			label: 'Format',
			options: [
				{ id: 'ebook', label: 'Ebooks' },
				{ id: 'any', label: 'All formats' }
			]
		}
	}
};
const read = (qs: string, s = spec) => readState(new URLSearchParams(qs), s);
const base = { filter: 'all', sort: 'title', genre: '', q: '', extras: { format: 'ebook' } };

describe('readState', () => {
	it.each([
		['', base],
		['filter=wanted&sort=size_desc', { ...base, filter: 'wanted', sort: 'size_desc' }],
		['sort=watched_asc,size_desc', { ...base, sort: 'watched_asc,size_desc' }],
		['filter=bogus&sort=bogus&format=bogus', base],
		['q=%20dune%20&genre=Sci-Fi', { ...base, q: 'dune', genre: 'Sci-Fi' }],
		['format=any', { ...base, extras: { format: 'any' } }]
	])('%s', (qs, want) => expect(read(qs)).toEqual(want));
	it('ignores a genre the list cannot use', () =>
		expect(read('genre=Drama', { ...spec, genres: false }).genre).toBe(''));
});

describe('urlQuery', () => {
	it('leaves every default out', () =>
		expect(Object.values(urlQuery(read(''), spec)).filter(Boolean)).toEqual([]));
	it.each(['filter=wanted', 'sort=watched_asc%2Csize_desc&genre=Sci-Fi&q=dune&format=any'])(
		'round-trips %s',
		(qs) => expect(viewKey(read(qs), spec)).toBe('/books?' + qs)
	);
});

describe('what counts as filtered', () => {
	it.each([
		['', true, false, 0],
		['sort=size_desc', false, false, 0],
		['filter=wanted', false, true, 0],
		['genre=Drama&format=any', false, true, 2],
		['q=x', false, true, 1]
	])('%s', (qs, plain, filtered, n) => {
		const s = read(qs);
		expect([isDefault(s, spec), isFiltered(s, spec), narrowedBy(s, spec)]).toEqual([
			plain,
			filtered,
			n
		]);
	});
});
