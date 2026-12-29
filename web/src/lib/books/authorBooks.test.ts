import { describe, expect, it } from 'vitest';
import type { Book } from '#lib/api/types.js';
import { byAuthor, shownOf, wantChoices } from './authorBooks.js';

const b = (id: string, over: Partial<Book> = {}) =>
	({
		id,
		title: id,
		is_in_library: false,
		want_status: 'none',
		series_id: null,
		series_name: null,
		series_index: null,
		...over
	}) as Book;
const inSeries = (id: string, s: string, n: number | null, owned = false) =>
	b(id, { series_id: s, series_name: `Series ${s}`, series_index: n, is_in_library: owned });

describe('byAuthor', () => {
	it('groups by series in order, counts what is owned, and leaves the rest standalone', () => {
		const out = byAuthor([
			inSeries('z2', 'Z', 2),
			b('Later'),
			inSeries('a1', 'A', 1, true),
			b('Owned', { is_in_library: true }),
			inSeries('z1', 'Z', 1, true),
			inSeries('z?', 'Z', null)
		]);
		expect(
			out.series.map((s) => ({ name: s.name, owned: s.owned, books: s.books.map((x) => x.id) }))
		).toEqual([
			{ name: 'Series A', owned: 1, books: ['a1'] },
			{ name: 'Series Z', owned: 1, books: ['z1', 'z2', 'z?'] }
		]);
		expect(out.standalone.map((x) => x.id)).toEqual(['Owned', 'Later']);
	});
	it('keeps two series with one name apart', () => {
		const same = { series_name: 'Saga' };
		const out = byAuthor([
			b('1', { series_id: 'x', ...same }),
			b('2', { series_id: 'y', ...same })
		]);
		expect(out.series).toHaveLength(2);
	});
});

describe('shownOf', () => {
	it.each([
		[5, false, 5],
		[16, false, 16],
		[17, false, 12],
		[17, true, 17]
	])('%i books, open %s: %i', (n, open, shown) =>
		expect(
			shownOf(
				Array.from({ length: n }, (_, i) => b(String(i))),
				open
			)
		).toHaveLength(shown)
	);
});

describe('wantChoices', () => {
	it.each([
		[true, 'none', []],
		[false, 'none', ['want', 'skip']],
		[false, 'pending', ['want', 'skip']],
		[false, 'failed', ['want', 'skip']],
		[false, 'wanted', ['skip']],
		[false, 'watching', ['skip']],
		[false, 'search_failed', ['skip']],
		[false, 'skipped', ['want']],
		[false, 'downloading', []],
		[false, 'ingesting', []]
	])('owned %s, %s', (owned, want_status, out) =>
		expect(wantChoices(b('x', { is_in_library: owned, want_status }))).toEqual(out)
	);
});
