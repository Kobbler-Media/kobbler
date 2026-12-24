import { describe, expect, it } from 'vitest';
import type { LivetvFollowAiring, LivetvOnNow } from '#lib/api/types.js';
import { airingProgramme, pickFavs } from './favs.js';

const H = 3_600_000;
const now = Date.parse('2026-12-24T09:00:00Z');
const iso = (h: number) => new Date(now + h * H).toISOString();
const airing = (title: string, from: number, to: number, source = 'tuner') =>
	({
		follow_id: title,
		source,
		title,
		subtitle: null,
		start_time: iso(from),
		end_time: iso(to),
		live: from <= 0 && to > 0,
		image_url: null,
		tint: null,
		channel: { id: 'c', name: 'Seven', logo_url: null },
		entry_id: title
	}) as LivetvFollowAiring;
const suggest = (...items: [string, number, number][]) =>
	({
		groups: [
			{
				items: items.map(([title, from, to]) => ({
					channel: { id: 'c', name: 'Seven' },
					guide: { id: title, title, start_time: iso(from), end_time: iso(to) },
					reason: 'You watch this'
				}))
			}
		]
	}) as unknown as LivetvOnNow;
const titles = (...a: Parameters<typeof pickFavs>) => pickFavs(...a).map((f) => f.title);

describe('pickFavs', () => {
	it('puts what is on first, then what is soonest, and drops what has ended', () => {
		const list = [
			airing('later', 5, 6),
			airing('soon', 1, 2),
			airing('over', -2, -1),
			airing('on', -0.5, 1),
			airing('next', 2, 3)
		];
		expect(titles(list, null, now)).toEqual(['on', 'soon', 'next', 'later']);
	});

	it('lists an airing two follows share once', () => {
		expect(titles([airing('a', 0, 1), airing('a', 0, 1)], null, now)).toEqual(['a']);
	});

	it('leaves IPTV airings to the IPTV page', () => {
		expect(titles([airing('a', 0, 1, 'iptv'), airing('b', 0, 1)], null, now)).toEqual(['b']);
	});

	it('keeps the description for the sheet', () => {
		expect(airingProgramme({ ...airing('a', 0, 1), description: 'What happens' }).synopsis).toBe(
			'What happens'
		);
	});

	it('leaves suggestions out once four followed shows are listed', () => {
		const four = ['a', 'b', 'c', 'd'].map((t, i) => airing(t, i, i + 1));
		expect(titles(four, suggest(['x', 0, 1]), now)).toEqual(['a', 'b', 'c', 'd']);
	});

	it('fills a short row up to six, without repeats or ended shows', () => {
		const got = pickFavs(
			[airing('Bluey', 0, 1)],
			suggest(
				['BLUEY', 0, 1],
				['old', -2, -1],
				['1', 0, 1],
				['1', 2, 3],
				['2', 0, 1],
				['3', 0, 1],
				['4', 0, 1],
				['5', 0, 1],
				['6', 0, 1]
			),
			now
		);
		expect(got.map((f) => f.title)).toEqual(['Bluey', '1', '2', '3', '4', '5']);
		expect(got.map((f) => f.suggested)).toEqual([false, true, true, true, true, true]);
	});
});
