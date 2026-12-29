import { describe, expect, it } from 'vitest';
import type { IptvNowRow } from '#lib/api/iptv.js';
import type { LivetvNowRow } from '#lib/api/livetv.js';
import type { LivetvFollowAiring } from '#lib/api/types.js';
import { channel, programme } from '../fixtures.js';
import {
	favRows,
	iptvRows,
	rowAt,
	rowNote,
	rowOf,
	tunerRows,
	yourChannels,
	type LiveRow
} from './liveRows.js';

const NOW = new Date(2026, 11, 24, 20, 42).getTime();
const MIN = 60_000;
const iso = (min: number) => new Date(NOW + min * MIN).toISOString();

const row = (id: string, over: Partial<LiveRow> = {}): LiveRow => ({
	key: id,
	id,
	number: null,
	channel: channel({ id, name: id }),
	show: programme({ id: `${id}-now`, start: NOW - 10 * MIN, end: NOW + 20 * MIN }),
	next: programme({ id: `${id}-next`, title: 'Later', start: NOW + 20 * MIN, end: NOW + 50 * MIN }),
	on: true,
	recordable: true,
	...over
});

const entry = (id: string, from: number, to: number) =>
	({ id, title: id, start_time: iso(from), end_time: iso(to), genres: [] }) as never;

const airing = (a: Partial<LivetvFollowAiring>): LivetvFollowAiring => ({
	follow_id: 'f',
	source: 'tuner',
	title: 'Show',
	subtitle: null,
	description: null,
	sides: [],
	start_time: iso(-5),
	end_time: iso(25),
	live: true,
	image_url: null,
	tint: null,
	channel: { id: 'sbs', name: 'SBS', logo_url: null },
	channels: [],
	entry_id: 'e',
	...a
});

describe('tuner rows', () => {
	it('keep the guide order and tell now from next', () => {
		const rows = tunerRows([
			{ channel: { id: 'b', name: 'B', lcn: 9 }, now: entry('x', -5, 5), next: entry('y', 5, 9) },
			{ channel: { id: 'a', name: 'A', lcn: 2 }, now: null, next: entry('z', 30, 60) }
		] as unknown as LivetvNowRow[]);
		expect(rows.map((r) => [r.id, r.number, r.show?.id, r.next?.id])).toEqual([
			['b', 9, 'x', 'y'],
			['a', 2, undefined, 'z']
		]);
	});

	it('are found by the id of any copy of the channel', () => {
		const rows = [row('a', { channel: channel({ id: 'a', alternates: ['a2'] }) })];
		expect(rowOf(rows, 'a2')?.id).toBe('a');
		expect(rowOf(rows, 'zz')).toBeNull();
		expect(rowOf(rows, null)).toBeNull();
	});
});

describe('your IPTV channels', () => {
	const fav = (channel_id: string, display_order: number) => ({
		channel_id,
		display_order,
		created_at: ''
	});
	const seen = (channel_id: string, min: number) => ({
		channel_id,
		watch_count: 1,
		last_watched_at: iso(min),
		duration_secs: 0
	});

	it('are favourites, then the latest watched, with the one playing always there', () => {
		expect(
			yourChannels(
				[fav('b', 2), fav('a', 1)],
				[seen('old', -90), seen('a', -5), seen('new', -9)],
				'x'
			)
		).toEqual(['a', 'b', 'new', 'old', 'x']);
	});

	it('come from an answer that has every channel and no next', () => {
		const item = (id: string): IptvNowRow => ({
			channel: { id, name: id, icon_url: null },
			current_program: null
		});
		const rows = iptvRows(['b', 'gone', 'a'], ['a', 'b', 'c'].map(item));
		expect(rows.map((r) => [r.id, r.show, r.next])).toEqual([
			['b', null, null],
			['a', null, null]
		]);
	});
});

describe('a row read a while ago', () => {
	it('moves on to the next show, and to nothing after that', () => {
		expect(rowAt(row('a'), NOW).show?.id).toBe('a-now');
		expect(rowAt(row('a'), NOW + 21 * MIN)).toMatchObject({ show: { id: 'a-next' }, next: null });
		expect(rowAt(row('a'), NOW + 60 * MIN).show).toBeNull();
	});
});

describe('favs', () => {
	it('list what is on before what is soonest, with the guide row where there is one', () => {
		const rows = favRows(
			'tuner',
			[row('sbs', { channel: channel({ id: 'sbs', name: 'SBS', logo: 'sbs.png' }) })],
			[
				airing({ entry_id: 'late', live: false, start_time: iso(300), end_time: iso(330) }),
				airing({ entry_id: 'soon', live: false, start_time: iso(30), end_time: iso(60) }),
				airing({ entry_id: 'on' }),
				airing({ entry_id: 'web', source: 'iptv' })
			],
			NOW
		);
		expect(rows.map((r) => [r.show?.id, r.on])).toEqual([
			['on', true],
			['soon', false],
			['late', false]
		]);
		expect(rows[0].channel.logo).toBe('sbs.png');
		expect(new Set(rows.map((r) => r.key)).size).toBe(3);
	});

	it('for IPTV play the best stream, count always-on channels as on, and drop what is over', () => {
		const rows = favRows(
			'iptv',
			[],
			[
				airing({
					source: 'always_on',
					live: false,
					start_time: null,
					end_time: null,
					entry_id: null,
					channel: { id: '247', name: '24/7', logo_url: null }
				}),
				airing({ source: 'event', end_time: null, channels: [{ id: 'best', name: 'Best' }] }),
				airing({
					source: 'iptv',
					live: false,
					start_time: iso(-60),
					end_time: iso(-5),
					channel: { id: 'o', name: 'Over', logo_url: null }
				}),
				airing({ entry_id: 'aerial' })
			],
			NOW
		);
		expect(rows.map((r) => [r.id, r.on])).toEqual([
			['247', true],
			['best', true]
		]);
	});
});

describe('what a row says', () => {
	const say = (r: LiveRow, o: { current?: boolean; fav?: boolean } = {}) =>
		rowNote(r, { current: false, fav: false, now: NOW, ...o });
	const bare = row('a', { show: null, next: null });

	it.each<[string, { mark: string; rest: string }, { mark: string; rest: string }]>([
		['on', say(row('a')), { mark: '', rest: '20 min left' }],
		['watching', say(row('a'), { current: true }), { mark: 'Watching', rest: '20 min left' }],
		['only next known', say(row('a', { show: null })), { mark: '', rest: 'Next 21:02 Later' }],
		['nothing known', say(bare), { mark: '', rest: 'Watch live' }],
		['watching, nothing known', say(bare, { current: true }), { mark: 'Watching', rest: '' }],
		['fav on now', say(row('SBS'), { fav: true }), { mark: 'On now', rest: 'SBS' }],
		[
			'fav tomorrow',
			say(
				row('SBS', {
					on: false,
					show: programme({ start: NOW + 11 * 60 * MIN, end: NOW + 12 * 60 * MIN })
				}),
				{ fav: true }
			),
			{ mark: '', rest: 'Tomorrow 07:42, SBS' }
		]
	])('%s', (_, said, want) => {
		expect(said).toEqual(want);
	});
});
