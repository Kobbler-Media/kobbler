import { describe, expect, it } from 'vitest';
import { isSort, SCREEN_SORTS, thenBy, thenLabel, withSortAt } from './sorts.js';

const options = [
	{ id: 'title', label: 'A to Z' },
	{ id: 'created_at', label: 'Recently added' },
	...SCREEN_SORTS
];

describe('isSort', () => {
	it.each([
		['title', true],
		['size_desc', true],
		['watched_asc,size_desc', true],
		['watched_asc,size_desc,file_date_asc', true],
		['size_desc,size_asc', false],
		['size_desc,title', true],
		['year_desc,rating_desc,title', true],
		['created_at,size_desc', true],
		['title,size_desc', false],
		['bogus', false],
		['', false]
	])('%s', (s, want) => expect(isSort(s, options)).toBe(want));
});

describe('thenBy', () => {
	it.each([
		['title', ''],
		[
			'year_desc',
			'title,created_at,rating_desc,rating_asc,size_desc,size_asc,watched_desc,watched_asc,file_date_desc,file_date_asc'
		],
		[
			'size_desc,watched_asc',
			'title,created_at,year_desc,year_asc,rating_desc,rating_asc,file_date_desc,file_date_asc'
		],
		['size_desc,title', '']
	])('%s', (s, want) =>
		expect(
			thenBy(s, options)
				.map((o) => o.id)
				.join()
		).toBe(want)
	);
});

describe('withSortAt', () => {
	it.each([
		['adds a second key', 'size_desc', 1, 'watched_asc', 'size_desc,watched_asc'],
		['removes the second key', 'size_desc,watched_asc', 1, '', 'size_desc'],
		[
			'keeps the second when the first changes',
			'size_desc,watched_asc',
			0,
			'size_asc',
			'size_asc,watched_asc'
		],
		[
			'drops a second key on the same column',
			'size_desc,watched_asc',
			0,
			'watched_desc',
			'watched_desc'
		],
		['title can come second', 'size_desc,watched_asc', 1, 'title', 'size_desc,title'],
		['title stands alone', 'size_desc,watched_asc', 0, 'title', 'title'],
		['cutting the middle cuts the rest', 'size_desc,watched_asc,file_date_asc', 1, '', 'size_desc']
	])('%s', (_, sort, level, id, want) => expect(withSortAt(sort, level, id)).toBe(want));
});

describe('thenLabel', () => {
	it.each([
		['Largest', 'then largest'],
		['A to Z', 'then A to Z']
	])('%s', (label, want) => expect(thenLabel({ id: 'x', label })).toBe(want));
});
