import { describe, expect, it } from 'vitest';
import type { MetadataResult } from '#lib/api/index.js';
import { bookExtras, bookLinks, bookValues, resultLine } from './book.js';

const res = (over: Partial<MetadataResult> = {}): MetadataResult => ({
	provider: 'hardcover',
	title: 'Dune',
	authors: ['Frank Herbert'],
	isbn: null,
	description: null,
	publisher: null,
	publish_date: null,
	language: null,
	page_count: null,
	cover_url: null,
	series: null,
	series_provider_id: null,
	series_index: null,
	subjects: [],
	external_id: null,
	confidence: 1,
	rating: null,
	rating_count: null,
	identifiers: null,
	...over
});

describe('bookValues', () => {
	it('puts a match in the shape the edit form uses', () => {
		const r = res({
			authors: ['Frank Herbert', 'Brian Herbert'],
			series: 'Dune',
			series_index: 1,
			publisher: 'Ace',
			publish_date: '1965-08-01',
			language: 'en',
			subjects: ['SF'],
			description: 'Spice.',
			cover_url: 'https://c/1.jpg'
		});
		expect(bookValues(r)).toEqual({
			title: 'Dune',
			authors: 'Frank Herbert, Brian Herbert',
			series: 'Dune',
			seriesIndex: '1',
			publisher: 'Ace',
			pubdate: '1965-08-01',
			language: 'en',
			genres: ['SF'],
			description: 'Spice.',
			cover: 'https://c/1.jpg'
		});
	});
	it('leaves a date it cannot place on a day empty', () => {
		expect(bookValues(res({ publish_date: '1965' })).pubdate).toBe('');
	});
});

describe('bookLinks', () => {
	it('keeps every linked source id, the first winning a clash', () => {
		const a = res({ provider: 'hardcover', external_id: 'hc1' });
		const b = res({
			provider: 'openlibrary',
			external_id: '/works/OL1',
			identifiers: { goodreads: 'g' }
		});
		const c = res({ provider: 'hardcover', external_id: 'hc2' });
		expect(bookLinks({ calibre: '9' }, [a, b, c], true)).toEqual({
			calibre: '9',
			hardcover: 'hc1',
			openlibrary: '/works/OL1',
			goodreads: 'g'
		});
	});
	it.each([
		['978-0-441-00590-1', { isbn13: '9780441005901' }],
		['0441005901', { isbn10: '0441005901' }],
		['not-an-isbn', null]
	])('isbn %s', (isbn, ids) => expect(bookLinks({}, [res({ isbn })], true)).toEqual(ids));
	it('is null when nothing is new', () => {
		expect(bookLinks({ hardcover: 'hc1' }, [res({ external_id: 'hc1' })], true)).toBeNull();
	});
	it('a match that was chosen corrects a wrong id, the first still winning a clash', () => {
		const linked = [
			res({ external_id: 'right', identifiers: { hardcover_slug: 'dune' } }),
			res({ external_id: 'other', isbn: '9780441005901' })
		];
		const wrong = { hardcover: 'wrong', hardcover_slug: 'doom', isbn13: '1', calibre: '9' };
		expect(bookLinks(wrong, linked, true)).toEqual({
			hardcover: 'right',
			hardcover_slug: 'dune',
			isbn13: '9780441005901',
			calibre: '9'
		});
	});
	it('a match nobody looked at only fills gaps', () => {
		const guess = res({ external_id: 'guess', isbn: '9780441005901' });
		expect(bookLinks({ hardcover: 'hc1' }, [guess], false)).toEqual({
			hardcover: 'hc1',
			isbn13: '9780441005901'
		});
	});
});

describe('bookExtras', () => {
	const linked = [
		res({
			authors_with_ids: [{ name: 'Frank Herbert', provider_id: '42' }],
			series: 'Dune',
			series_provider_id: '7',
			page_count: 600,
			rating: 4.2,
			rating_count: 10
		})
	];
	it('carries provider ids for authors and series taken from a match, and fills page count and rating', () => {
		expect(
			bookExtras({ authors: 'Frank Herbert', series: 'Dune' }, linked, {
				page_count: null,
				rating: null
			})
		).toEqual({
			authors: [{ name: 'Frank Herbert', hardcover_id: '42' }],
			series_hardcover_id: '7',
			page_count: 600,
			rating: 4.2,
			rating_count: 10
		});
	});
	it('adds nothing for values typed by hand or already known', () => {
		expect(
			bookExtras({ authors: 'Someone Else', series: 'Other' }, linked, {
				page_count: 500,
				rating: 3
			})
		).toEqual({});
	});
});

describe('resultLine', () => {
	it.each([
		[res({ publish_date: '1965-08-01' }), 'Frank Herbert · 1965'],
		[res({ series: 'Dune', series_index: 2 }), 'Frank Herbert · Dune #2'],
		[res({ authors: [] }), '']
	])('%#', (r, out) => expect(resultLine(r)).toBe(out));
});
