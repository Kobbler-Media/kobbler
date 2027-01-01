import { describe, expect, it, vi } from 'vitest';
import type { StremioHistoryItem, WatchHistoryItem } from '#lib/api/discover.js';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));
const { excludeNext, historyHref, historyMeta, keyOf, stremioVisible, titlesOf } =
	await import('./history.js');

const item = (p: Partial<WatchHistoryItem>): WatchHistoryItem => ({
	media_type: 'movie',
	tmdb_id: 1,
	title: 'Dune',
	year: 2021,
	poster_url: null,
	last_watched_at: null,
	sources: ['local'],
	excluded: false,
	...p
});

describe('historyHref', () => {
	it.each([
		[item({ movie_id: 'm1' }), '/movies/m1'],
		[item({ media_type: 'tv', show_id: 's1' }), '/tv/s1'],
		[item({ media_type: 'tv', tmdb_id: 9 }), '/discover/tv/tmdb/9'],
		[item({ tmdb_id: null }), null]
	])('%#', (i, want) => expect(historyHref(i)).toBe(want));
});

describe('historyMeta', () => {
	it('names every source in plain words', () => {
		expect(historyMeta(item({ media_type: 'tv', sources: ['local', 'stremio'] }))).toBe(
			'2021 · Series · Watched here and Stremio'
		);
	});
});

it('tells apart titles of one name that TMDB has no id for', () => {
	const unknown = { media_type: 'movie' as const, tmdb_id: null };
	const keys = [item({ ...unknown, movie_id: 'a' }), item({ ...unknown, movie_id: 'b' })].map(
		keyOf
	);
	expect(new Set(keys).size).toBe(2);
});

describe('titlesOf', () => {
	it('skips titles without a TMDB id', () => {
		expect(
			titlesOf([item({}), item({ tmdb_id: null }), item({ media_type: 'tv', tmdb_id: 4 })])
		).toEqual([
			{ media_type: 'movie', tmdb_id: 1 },
			{ media_type: 'tv', tmdb_id: 4 }
		]);
	});
});

describe('excludeNext', () => {
	it.each([
		[[], true],
		[[{ excluded: false }], true],
		[[{ excluded: true }, { excluded: false }], true],
		[[{ excluded: true }, { excluded: true }], false]
	])('%o', (chosen, want) => expect(excludeNext(chosen)).toBe(want));
});

describe('stremioVisible', () => {
	const s = (title: string, imported: boolean) => ({ title, imported }) as StremioHistoryItem;
	const all = [s('Dune', false), s('Andor', true), s('Dune Prophecy', true)];
	it.each([
		['new', '', ['Dune']],
		['imported', '', ['Andor', 'Dune Prophecy']],
		['all', 'dune', ['Dune', 'Dune Prophecy']]
	] as const)('%s %s', (f, q, want) =>
		expect(stremioVisible(all, f, q).map((i) => i.title)).toEqual(want)
	);
});
