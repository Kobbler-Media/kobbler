import { describe, expect, it } from 'vitest';
import type { Book } from '#lib/api/types.js';
import { readState } from '#lib/library/list/query.js';
import { hasLetters } from '#lib/library/list/section.js';
import { audiobookTile, bookParams, books } from './list.js';

const set = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const params = (qs: string, page = {}) =>
	set(bookParams(readState(new URLSearchParams(qs), books.spec), 'ebook', { limit: 100, ...page }));
const base = { format: 'ebook', limit: 100 };

describe('bookParams', () => {
	it.each([
		['', { want_status: 'library_visible', sort: 'title' }],
		['filter=library', { in_library: true, sort: 'title' }],
		['filter=wanted', { want_status: 'active', sort: 'title' }],
		['where=orphaned', { in_library: true, orphaned: true, sort: 'title' }],
		['where=pending', { in_library: true, filter: 'pending', sort: 'title' }],
		[
			'sort=created_at&genre=Fantasy',
			{ want_status: 'library_visible', sort: 'created_at', genre: 'Fantasy' }
		],
		['sort=size_desc,title', { want_status: 'library_visible', sort: 'size_desc,title' }],
		['q=dune&sort=size_desc', { want_status: 'library_visible', search: 'dune' }]
	])('%s', (qs, want) => expect(params(qs)).toEqual({ ...base, ...want }));

	it('pages a list by cursor and a search by position', () => {
		const page = { cursor: 'c', direction: 'forward' as const, offset: 100 };
		expect(params('', page)).toMatchObject({ cursor: 'c', direction: 'forward' });
		expect(params('', page)).not.toHaveProperty('search_offset');
		expect(params('q=dune', page)).toMatchObject({ search_offset: 100 });
		expect(params('q=dune', page)).not.toHaveProperty('cursor');
	});
});

describe('audiobookTile', () => {
	const book = (o: Partial<Book>) =>
		({
			id: 'b1',
			title: 'B',
			authors: [{ name: 'Ann' }],
			duration_seconds: 37800,
			created_at: '2026-01-01',
			...o
		}) as Book;
	it('opens to listen, says who wrote it and how long it is', () =>
		expect(audiobookTile(book({ is_in_library: true }), 'title')).toMatchObject({
			href: '/audiobooks/b1',
			meta: 'Ann · 10h 30m'
		}));
	it('opens a wanted one as a book', () =>
		expect(
			audiobookTile(book({ is_in_library: false, want_status: 'wanted' }), 'title')
		).toMatchObject({
			href: '/books/b1',
			status: 'wanted'
		}));
});

describe('letters', () => {
	it.each([
		['', true],
		['genre=Fantasy&filter=wanted', true],
		['where=synced', true],
		['where=orphaned', false],
		['sort=size_desc', false]
	])('%s', (qs, want) =>
		expect(hasLetters(books, readState(new URLSearchParams(qs), books.spec))).toBe(want)
	);
});
