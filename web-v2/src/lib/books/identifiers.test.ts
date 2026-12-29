import { describe, expect, it } from 'vitest';
import { identifierPatch, identifierRows, providerLinks } from './identifiers.js';

describe('providerLinks', () => {
	it.each([
		['book', { hardcover: '427', hardcover_slug: 'dune' }, 'https://hardcover.app/books/dune'],
		['author', { hardcover_slug: 'frank' }, 'https://hardcover.app/authors/frank'],
		['series', { hardcover_slug: 'dune' }, 'https://hardcover.app/series/dune'],
		['book', { openlibrary: '/works/OL1W' }, 'https://openlibrary.org/works/OL1W'],
		['book', { openlibrary: 'OL1W' }, 'https://openlibrary.org/works/OL1W'],
		['book', { openlibrary: 'OL1M' }, 'https://openlibrary.org/books/OL1M'],
		['author', { openlibrary: 'OL1A' }, 'https://openlibrary.org/authors/OL1A'],
		['book', { isbn13: '978-0-441-00590-1' }, 'https://openlibrary.org/isbn/9780441005901'],
		['book', { googlebooks: 'zyT' }, 'https://books.google.com/books?id=zyT'],
		['book', { goodreads: '44' }, 'https://www.goodreads.com/book/show/44'],
		['author', { goodreads: '58' }, 'https://www.goodreads.com/author/show/58'],
		['series', { goodreads: '9' }, 'https://www.goodreads.com/series/9'],
		['book', { asin: 'B00B7NPRY8' }, 'https://www.amazon.com/dp/B00B7NPRY8'],
		['book', { audnexus: 'B002V0QK4C' }, 'https://www.audible.com/pd/B002V0QK4C'],
		['book', { librarything: '12' }, 'https://www.librarything.com/work/12']
	] as const)('%s %j', (kind, ids, href) =>
		expect(providerLinks(ids, kind).map((l) => l.href)).toEqual([href])
	);
	it.each([
		['a Hardcover number, which has no page', { hardcover: '427' }],
		['an id nobody publishes', { calibre: '9' }],
		['an empty value', { goodreads: ' ' }],
		['nothing', undefined]
	])('leaves out %s', (_, ids) => expect(providerLinks(ids, 'book')).toEqual([]));
	it('links a provider once, by its own id before the ISBN', () => {
		const links = providerLinks(
			{ isbn13: '9780441005901', openlibrary: 'OL1W', isbn: '1' },
			'book'
		);
		expect(links).toEqual([{ label: 'Open Library', href: 'https://openlibrary.org/works/OL1W' }]);
	});
	it('does not let an id reach outside its path', () => {
		expect(providerLinks({ goodreads: '1?x=/../y' }, 'book')[0].href).toBe(
			'https://www.goodreads.com/book/show/1%3Fx%3D%2F..%2Fy'
		);
	});
});

describe('identifierPatch', () => {
	const now = { hardcover: '427', isbn13: '9780441005901' };
	const rows = identifierRows(now);
	it.each([
		['nothing changed', rows, {}],
		['a corrected id', [{ ...rows[0], value: ' 500 ' }, rows[1]], { hardcover: '500' }],
		['a new one', [...rows, { key: ' GoodReads ', value: '44' }], { goodreads: '44' }],
		[
			'an ISBN with dashes',
			[rows[0], { key: 'isbn13', value: '978-0-441-00590-2' }],
			{ isbn13: '9780441005902' }
		],
		['a blank new row', [...rows, { key: '', value: '' }], {}],
		['a row taken out', [rows[1]], { hardcover: null }],
		['an emptied value', [{ ...rows[0], value: ' ' }, rows[1]], { hardcover: null }],
		['a named new row without a value', [...rows, { key: 'goodreads', value: '' }], {}]
	])('%s', (_, r, out) => expect(identifierPatch(now, r)).toEqual(out));
	it.each([
		['a value without a name', [{ key: '', value: '44' }], /which site/],
		['the same name twice', [...rows, { key: 'hardcover', value: '9' }], /twice/],
		['a broken ISBN', [{ key: 'isbn13', value: '12' }], /ISBN/]
	])('refuses %s', (_, r, msg) => expect(() => identifierPatch(now, r)).toThrow(msg));
});
