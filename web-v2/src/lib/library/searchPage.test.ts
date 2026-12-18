import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));
const { searchView, mayHaveMore, addKinds } = await import('./searchPage.js');
import type { SearchHit } from '#lib/api/search.js';

const movie = (id: string): SearchHit => ({
	type: 'movie',
	id,
	title: 'Dune ' + id,
	year: 2021,
	directors: [],
	genres: [],
	poster_url: null,
	is_in_library: true,
	want_status: 'none',
	first_letter: 'D'
});
const book = (id: string): SearchHit => ({
	type: 'book',
	id,
	title: 'Dune',
	authors: ['Frank Herbert'],
	series_name: null,
	series_index: null,
	cover_url: null,
	is_in_library: true,
	want_status: 'none',
	ingest_status: null,
	has_audiobook: false,
	has_ebook: true,
	narrator: null
});

const res = {
	top_hits: [movie('1'), book('b1')],
	remaining: [movie('2'), movie('3'), movie('4'), movie('5'), book('b2')]
};

describe('searchView', () => {
	it('keeps every hit in its section, not the palette three', () => {
		const v = searchView(res, null);
		expect(v.top.map((t) => t.key)).toEqual(['movie:1', 'book:b1']);
		expect(v.sections.find((s) => s.key === 'video')?.items).toHaveLength(4);
		expect(v.total).toBe(7);
	});
	it('adds passages from books as their own section, linked to the moment', () => {
		const passage = {
			id: 's1',
			book_id: 'a1',
			source_type: 'audio' as const,
			file_id: 'f',
			segment_index: 3,
			start_seconds: 75.4,
			text: 'the spice must flow',
			book_title: 'Dune',
			chapter_title: 'Book One'
		};
		const v = searchView(res, null, [passage]);
		const s = v.sections.at(-1)!;
		expect(s.key).toBe('passages');
		expect(s.items[0]).toMatchObject({
			title: 'the spice must flow',
			detail: 'Dune · Book One',
			href: '/audiobooks/a1?file=f&t=75'
		});
		expect(v.total).toBe(8);
		expect(searchView(res, 'passages', [passage]).sections.map((x) => x.key)).toEqual(['passages']);
	});
	it('with one section picked, folds its top hits back in and drops the others', () => {
		const v = searchView(res, 'video');
		expect(v.top).toEqual([]);
		expect(v.sections.map((s) => s.key)).toEqual(['video']);
		expect(v.sections[0].items.map((i) => i.key)).toEqual([
			'movie:1',
			'movie:2',
			'movie:3',
			'movie:4',
			'movie:5'
		]);
	});
});

describe('mayHaveMore', () => {
	it.each([
		[7, 1, false],
		[10, 1, true],
		[99, 10, false],
		[100, 10, true]
	])('%i hits at limit %i', (n, limit, want) => {
		const r = { top_hits: [], remaining: Array.from({ length: n }, (_, i) => movie(String(i))) };
		expect(mayHaveMore(r, limit)).toBe(want);
	});
});

describe('addKinds', () => {
	it.each([
		[null, ['tv', 'movie', 'book']],
		['movie', ['movie']],
		['book', ['book']],
		['junk', ['tv', 'movie', 'book']]
	])('%s', (k, want) => expect(addKinds(k)).toEqual(want));
});
