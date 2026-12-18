import { describe, expect, it } from 'vitest';
import type { AuthorMetadataSearchResult } from '#lib/api/index.js';
import type { SeriesSearchResult } from '#lib/api/types.js';
import {
	collectionForm,
	collectionPatch,
	createFromHit,
	matchFromHit,
	toHits
} from './collectionEdit.js';

const author = { id: 'a', name: 'Iain Banks', bio: null, image_url: 'http://x/a.jpg' };
const series = {
	id: 's',
	name: 'Culture',
	description: 'Ships.',
	image_url: null,
	total_book_count: 10
};

describe('collection edit', () => {
	it.each([
		['author unchanged', 'author', author, {}, null],
		['author rename', 'author', author, { name: ' Iain M. Banks ' }, { name: 'Iain M. Banks' }],
		['author bio', 'author', author, { about: 'Scottish writer.' }, { bio: 'Scottish writer.' }],
		[
			'author picture',
			'author',
			author,
			{ image: 'http://x/b.jpg' },
			{ image_url: 'http://x/b.jpg' }
		],
		[
			'series description and count',
			'series',
			series,
			{ about: 'Minds.', total: '9' },
			{ description: 'Minds.', total_book_count: 9 }
		],
		['series count not a number', 'series', series, { total: 'ten' }, null],
		['blank name', 'series', series, { name: '  ' }, null]
	] as const)('%s', (_, kind, entity, change, want) => {
		expect(collectionPatch(kind, { ...collectionForm(kind, entity), ...change }, entity)).toEqual(
			want
		);
	});
});

const authorHit: AuthorMetadataSearchResult = {
	provider: 'hardcover',
	external_id: '42',
	slug: 'iain-banks',
	name: 'Iain Banks',
	image_url: 'http://h/a.jpg',
	bio: null,
	book_count: 30,
	confidence: 0.9
};
const seriesHit: SeriesSearchResult = {
	provider: 'hardcover',
	name: 'Culture',
	authors: ['Iain M. Banks'],
	description: 'Ships.',
	book_count: 10,
	image_url: null,
	books: [],
	external_id: '7',
	slug: 'culture',
	confidence: 0.9
};

describe('provider hits', () => {
	it('describes each kind', () => {
		expect(toHits('author', [authorHit])[0]).toMatchObject({
			key: 'hardcover:42',
			name: 'Iain Banks',
			detail: '30 books'
		});
		expect(toHits('series', [seriesHit])[0]).toMatchObject({
			key: 'hardcover:7',
			name: 'Culture',
			detail: 'Iain M. Banks · 10 books'
		});
	});
	it('drops a series hit with no id, since it cannot be linked', () => {
		expect(toHits('series', [{ ...seriesHit, external_id: null }])).toEqual([]);
	});
	it.each([
		[
			'author',
			authorHit,
			{
				provider: 'hardcover',
				provider_id: '42',
				provider_slug: 'iain-banks',
				image_url: 'http://h/a.jpg'
			}
		],
		[
			'series',
			seriesHit,
			{
				provider: 'hardcover',
				provider_id: '7',
				provider_slug: 'culture',
				image_url: null,
				description: 'Ships.',
				total_book_count: 10
			}
		]
	] as const)('applies a %s match', (kind, r, want) => {
		expect(matchFromHit(toHits(kind, [r])[0])).toEqual(want);
	});
	it.each([
		[
			'author',
			authorHit,
			{
				name: 'Iain Banks',
				identifiers: { hardcover: '42', hardcover_slug: 'iain-banks' },
				image_url: 'http://h/a.jpg',
				auto_want_mode: 'new_only'
			}
		],
		[
			'series',
			seriesHit,
			{
				name: 'Culture',
				identifiers: { hardcover: '7', hardcover_slug: 'culture' },
				description: 'Ships.',
				total_book_count: 10,
				auto_want_mode: 'inherit'
			}
		]
	] as const)('creates a %s from a hit', (kind, r, want) => {
		expect(createFromHit(toHits(kind, [r])[0], want.auto_want_mode)).toEqual(want);
	});
});
