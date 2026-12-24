import { describe, expect, it } from 'vitest';
import type { TvEpisode, TvSeason } from '#lib/api/types.js';
import { episodeBefore, episodeNote, inOrder, seasonName, unavailable } from './episodes.js';

const ep = (id: string, order: number, over: Partial<TvEpisode> = {}) =>
	({
		id,
		episode_identifier: String(order).padStart(2, '0'),
		episode_sort_order: order,
		is_in_library: true,
		title: null,
		air_date: '2026-01-01',
		runtime: 54,
		...over
	}) as TvEpisode;
const season = (n: number, episodes: TvEpisode[], is_special = false) =>
	({
		id: `s${n}`,
		season_identifier: String(n).padStart(2, '0'),
		season_sort_order: n,
		is_special,
		episodes
	}) as TvSeason;

const NOW = new Date(2026, 11, 24);
const seasons = [
	season(0, [ep('sp1', 1), ep('sp2', 2)], true),
	season(2, [ep('2x1', 1), ep('2x3', 3), ep('2x2', 2, { is_in_library: false })]),
	season(1, [ep('1x1', 1), ep('1x2', 2)])
];

it('puts seasons in viewing order with the specials last', () => {
	expect(inOrder(seasons).map((s) => seasonName(s))).toEqual(['Season 1', 'Season 2', 'Specials']);
	expect(seasonName(seasons[1], true)).toBe('S2');
});

describe('the episode before', () => {
	it.each([
		['1x2', false, '1x1'],
		['2x1', false, '1x2'],
		['2x3', false, '2x1'],
		['2x3', true, '2x2'],
		['1x1', false, undefined],
		['sp2', false, 'sp1'],
		['sp1', false, undefined],
		['gone', false, undefined]
	])('%s, streaming %s, is %s', (id, streams, want) => {
		expect(episodeBefore(seasons, id, streams)?.id).toBe(want);
	});
});

describe('an episode that cannot be played', () => {
	it.each<[string, Partial<TvEpisode>, boolean, string | null]>([
		['in the library', {}, false, null],
		[
			'fetched before it airs',
			{ is_in_library: false, copy_on_disk: true, air_date: '2027-01-03' },
			false,
			null
		],
		['not out yet', { is_in_library: false, air_date: '2027-01-03' }, true, '3 Jan 2027'],
		['missing', { is_in_library: false }, false, 'not in the library'],
		['missing but can be streamed', { is_in_library: false }, true, null]
	])('%s', (_, over, streams, want) => {
		expect(unavailable(ep('x', 1, over), streams, NOW)).toBe(want);
	});

	it('says so after its number and length', () => {
		const e = ep('x', 3, { watched: true });
		expect(episodeNote(seasons[1], e, false, NOW)).toBe('S2 E3, watched, 54m');
	});
});
