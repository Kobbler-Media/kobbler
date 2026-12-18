import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));

const {
	authorNames,
	bookCover,
	bookStatus,
	bookTile,
	bySeriesIndex,
	readableFormats,
	seriesIndex,
	seriesLabel
} = await import('./tiles.js');
import type { Book } from '#lib/api/types.js';

const book = (over: Partial<Book> = {}): Book =>
	({
		id: 'b1',
		title: 'Mistborn',
		authors: [{ id: 'a1', name: 'Brandon Sanderson' }],
		formats: ['EPUB'],
		cover_url: null,
		updated_at: '2026-12-01T00:00:00Z',
		is_in_library: true,
		want_status: 'none',
		series_index: null,
		...over
	}) as Book;

describe('readableFormats', () => {
	it.each([
		[['EPUB', 'MP3'], ['EPUB']],
		[['KEPUB'], ['KEPUB']],
		[['M4B', 'mp3'], []],
		[null, []]
	])('%j -> %j', (input, out) => expect(readableFormats(input)).toEqual(out));
});

describe('series labels', () => {
	it.each([
		[2, '2'],
		[2.5, '2.5'],
		[1.333, '1.33'],
		[null, '']
	])('index %s -> %s', (i, out) => expect(seriesIndex(i)).toBe(out));
	it('names the position when there is one', () => {
		expect(seriesLabel('Mistborn', 1)).toBe('Mistborn, book 1');
		expect(seriesLabel('Mistborn', null)).toBe('Mistborn');
		expect(seriesLabel(null, 3)).toBe('');
	});
});

describe('bookCover', () => {
	it('cache-busts with updated_at and has no fallback image', () => {
		expect(bookCover(book({ cover_url: '/c' }))).toBe('/c?t=2026-12-01T00%3A00%3A00Z');
		expect(bookCover(book())).toBeNull();
	});
});

describe('bookStatus', () => {
	it.each([
		[{ is_in_library: true, want_status: 'none' }, 'library'],
		[{ is_in_library: undefined, want_status: undefined }, 'library'],
		[{ is_in_library: false, want_status: 'wanted' }, 'wanted'],
		[{ is_in_library: false, want_status: 'downloading' }, 'wanted'],
		[{ is_in_library: false, want_status: 'skipped' }, undefined]
	])('%j -> %s', (b, out) => expect(bookStatus(b as Book)).toBe(out));
});

describe('bookTile', () => {
	it('links to the book and names the author inside the art', () => {
		const t = bookTile(
			book({
				authors: [
					{ id: 'a', name: 'A' },
					{ id: 'b', name: 'B' }
				]
			})
		);
		expect(t).toMatchObject({
			href: '/books/b1',
			title: 'Mistborn',
			meta: 'A, B',
			status: 'library',
			poster: null
		});
		expect(authorNames(book({ authors: [] }))).toBe('');
	});
	it('shows the series position in series grids', () => {
		expect(bookTile(book({ series_index: 3 }), 'series').meta).toBe('Book 3');
		expect(bookTile(book(), 'series').meta).toBe('Brandon Sanderson');
	});
});

describe('bySeriesIndex', () => {
	it('orders by position, unnumbered last by title', () => {
		const list = [
			book({ title: 'Z', series_index: null }),
			book({ title: 'B', series_index: 2 }),
			book({ title: 'A', series_index: null }),
			book({ title: 'C', series_index: 1 })
		];
		expect(list.sort(bySeriesIndex).map((b) => b.title)).toEqual(['C', 'B', 'A', 'Z']);
	});
});
