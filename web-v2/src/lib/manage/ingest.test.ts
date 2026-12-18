import { describe, expect, it } from 'vitest';
import {
	applyPayload,
	approveEach,
	byline,
	displayTitle,
	ingestPill,
	splitAuthors
} from './ingest.js';
import type { Book } from '#lib/api/types.js';
import type { MetadataResult } from '#lib/api/library.js';

const book = (o: Partial<Book> = {}) =>
	({
		id: 'b',
		title: '',
		authors: [],
		series_name: null,
		series_index: null,
		ingest_info: null,
		...o
	}) as unknown as Book;

describe('ingestPill', () => {
	it.each([
		['pending', 'To review', 'want'],
		['error', 'Failed', 'bad'],
		['extracting', 'Reading file', 'busy'],
		[null, 'To review', 'want']
	])('%s', (s, label, tone) => expect(ingestPill(s)).toEqual({ label, tone }));
});

describe('displayTitle and byline', () => {
	it('falls back to the file name and pending authors', () => {
		const b = book({
			ingest_info: {
				file_name: 'x.epub',
				pending_authors: [{ name: 'Ann' }],
				pending_series: { name: 'S' },
				pending_series_index: 2
			} as Book['ingest_info']
		});
		expect([displayTitle(b), byline(b)]).toEqual(['x.epub', 'Ann · S #2']);
	});
	it('prefers the book fields', () => {
		const b = book({
			title: 'T',
			authors: [{ id: null, name: 'Bo' }],
			series_name: 'Z',
			series_index: 1
		});
		expect([displayTitle(b), byline(b)]).toEqual(['T', 'Bo · Z #1']);
	});
});

describe('applyPayload', () => {
	const r: MetadataResult = {
		provider: 'hardcover',
		title: 'Dune',
		authors: ['Frank Herbert'],
		authors_with_ids: [{ name: 'Frank Herbert', provider_id: '42' }],
		isbn: '1',
		description: 'd',
		publisher: null,
		publish_date: null,
		language: null,
		page_count: 600,
		cover_url: 'c',
		series: 'Dune',
		series_provider_id: '7',
		series_index: 1,
		subjects: ['sf'],
		external_id: 'e',
		confidence: 1,
		rating: 4.2,
		rating_count: 9,
		identifiers: null
	};
	it('maps a hardcover result onto apply-metadata', () => {
		expect(applyPayload(r)).toEqual({
			title: 'Dune',
			authors: [{ name: 'Frank Herbert', hardcover_id: '42' }],
			isbn: '1',
			description: 'd',
			cover_url: 'c',
			provider: 'hardcover',
			external_id: 'e',
			series: 'Dune',
			series_hardcover_id: '7',
			series_index: 1,
			page_count: 600,
			subjects: ['sf'],
			rating: 4.2,
			rating_count: 9
		});
	});
	it('drops provider author ids from other providers', () => {
		expect(applyPayload({ ...r, provider: 'openlibrary' }).authors).toEqual([
			{ name: 'Frank Herbert' }
		]);
	});
});

describe('splitAuthors', () => {
	it.each([
		['A, B & C', ['A', 'B', 'C']],
		['  ', []]
	])('%s', (t, out) => expect(splitAuthors(t).map((a) => a.name)).toEqual(out));
});

describe('approveEach', () => {
	it.each([
		['adds every item', ['a', 'b'], [], { added: 2, failed: [] }],
		[
			'keeps going past a failure and names it',
			['a', 'b', 'c'],
			['b'],
			{ added: 2, failed: ['b'] }
		],
		['does nothing with no selection', [], [], { added: 0, failed: [] }]
	])('%s', async (_n, ids, bad, want) => {
		const seen: string[] = [];
		const r = await approveEach(ids, async (id) => {
			seen.push(id);
			if (bad.includes(id)) throw new Error('nope');
		});
		expect(seen).toEqual(ids);
		expect(r).toEqual(want);
	});
});
