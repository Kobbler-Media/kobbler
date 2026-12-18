import { describe, expect, it } from 'vitest';
import {
	apiParams,
	DEFAULTS,
	letterLookup,
	parseQuery,
	toUrlQuery,
	type BookQuery
} from './query.js';

const q = (over: Partial<BookQuery> = {}): BookQuery => ({ ...DEFAULTS, ...over });

describe('parseQuery', () => {
	it.each([
		['', DEFAULTS],
		[
			'status=wanted&sort=title&format=any&q=%20dune%20&shelf=s1',
			{ q: 'dune', status: 'wanted', sort: 'title', format: 'any', shelf: 's1' }
		],
		['status=bogus&sort=nope&format=pdf', DEFAULTS]
	])('%s', (search, out) => expect(parseQuery(new URLSearchParams(search))).toEqual(out));
});

describe('toUrlQuery', () => {
	it('leaves defaults out', () => {
		expect(toUrlQuery(DEFAULTS)).toEqual({});
		expect(toUrlQuery(q({ status: 'library', q: 'x' }))).toEqual({ status: 'library', q: 'x' });
	});
	it('round-trips through parseQuery', () => {
		const state = q({
			status: 'pending',
			sort: 'size',
			format: 'audiobook',
			shelf: 'abc',
			q: 'hi'
		});
		const sp = new URLSearchParams(toUrlQuery(state) as Record<string, string>);
		expect(parseQuery(sp)).toEqual(state);
	});
});

describe('apiParams', () => {
	it.each<[string, Partial<BookQuery>, Record<string, unknown>]>([
		[
			'all is library-visible',
			{},
			{ want_status: 'library_visible', format: 'ebook', sort: 'created_at' }
		],
		['in library', { status: 'library' }, { in_library: true }],
		['wanted', { status: 'wanted' }, { want_status: 'wanted' }],
		['orphaned', { status: 'orphaned' }, { in_library: true, orphaned: true }],
		['synced', { status: 'synced' }, { in_library: true, filter: 'synced' }],
		['pending', { status: 'pending' }, { in_library: true, filter: 'pending' }],
		['title sort', { sort: 'title' }, { sort: 'title' }],
		['storage sort', { sort: 'size' }, { sort: 'size_desc' }],
		['file date', { sort: 'file_date' }, { sort: 'file_date_desc' }]
	])('%s', (_, over, expected) =>
		expect(apiParams(q(over), {}, 60)).toMatchObject({ limit: 60, ...expected })
	);

	it('sends no format for all formats', () =>
		expect('format' in apiParams(q({ format: 'any' }), {}, 60)).toBe(false));

	it('pages a search by offset and ignores the sort', () => {
		const p = apiParams(q({ q: 'dune', sort: 'size' }), { offset: 60, cursor: 'c' }, 60);
		expect(p).toMatchObject({ search: 'dune', search_offset: 60 });
		expect(p.sort).toBeUndefined();
		expect(p.cursor).toBeUndefined();
	});
	it('starts a letter jump at its book', () => {
		expect(apiParams(q({ sort: 'title' }), { around: 'b1' }, 60)).toMatchObject({
			around: 'b1',
			around_before: 0,
			sort: 'title'
		});
	});
	it('pages a browse by cursor', () => {
		expect(apiParams(q(), { cursor: 'c1', offset: 60 }, 60)).toMatchObject({ cursor: 'c1' });
		expect(apiParams(q(), { cursor: 'c1', offset: 60 }, 60).search_offset).toBeUndefined();
	});
});

describe('letterLookup', () => {
	it.each<[string, Partial<BookQuery>, ReturnType<typeof letterLookup>]>([
		['title sort', { sort: 'title' }, { inLibrary: true, filter: 'all', format: 'ebook' }],
		[
			'synced, any format',
			{ sort: 'title', status: 'synced', format: 'any' },
			{ inLibrary: true, filter: 'synced', format: undefined }
		],
		['recent sort', {}, null],
		['a search', { sort: 'title', q: 'dune' }, null],
		['a shelf', { sort: 'title', shelf: 's1' }, null],
		['wanted', { sort: 'title', status: 'wanted' }, null],
		['outside media roots', { sort: 'title', status: 'orphaned' }, null]
	])('%s', (_, over, want) => expect(letterLookup(q(over))).toEqual(want));
});
