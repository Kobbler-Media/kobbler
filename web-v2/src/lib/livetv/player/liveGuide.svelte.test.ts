import { beforeEach, expect, it, vi } from 'vitest';
import type { IptvProgramme, IptvSession } from '#lib/api/iptv.js';
import { channel, programme } from '../fixtures.js';

const api = vi.hoisted(() => ({ getIptvEpgGrid: vi.fn(async () => ({ grid: [] })) }));
vi.mock('#lib/api/index.js', () => api);
vi.mock('../follows.svelte.js', () => ({ follows: { airings: [] } }));
const { LiveGuide } = await import('./liveGuide.svelte.js');
type Row = InstanceType<typeof LiveGuide>['rows'][number];

const NOW = Date.now();
const MIN = 60_000;
const show = (id: string, from: number, to: number) =>
	programme({ id, title: id, start: NOW + from * MIN, end: NOW + to * MIN });
const row = (id: string, minutes = 60): Row => ({
	key: id,
	id,
	number: null,
	channel: channel({ id, name: id, source: 'iptv' }),
	show: show(`${id}-old`, -5, minutes - 5),
	next: null,
	on: true,
	recordable: true
});
const listed = (title: string, from: number, to: number) =>
	({
		id: title,
		channel_id: 'a',
		title,
		description: null,
		start_time: new Date(NOW + from * MIN).toISOString(),
		stop_time: new Date(NOW + to * MIN).toISOString(),
		categories: []
	}) as unknown as IptvProgramme;

beforeEach(() => vi.clearAllMocks());

it('takes what is on and next, and catch-up, from the session', () => {
	const guide = new LiveGuide('iptv', [row('a'), row('b')]);
	guide.opened('a', {
		has_catchup: true,
		catchup_days: 3,
		now: listed('Film', -10, 90),
		next: listed('News', 90, 120)
	} as IptvSession);
	expect(guide.programmes('a').map((p) => p.title)).toEqual(['Film', 'News']);
	expect(guide.row('a', NOW)?.channel.catchupDays).toBe(3);
	expect(guide.programmes('b').map((p) => p.title)).toEqual(['b-old']);
});

it('keeps the list when an older server says nothing about it', () => {
	const guide = new LiveGuide('iptv', [row('a')]);
	guide.opened('a', {} as IptvSession);
	expect(guide.programmes('a').map((p) => p.title)).toEqual(['a-old']);
});

it.each([
	['nothing for a long show', 60, 0],
	['the hours around a short one, which may be part of a run', 10, 1]
])('asks for %s', async (_n, minutes, calls) => {
	const guide = new LiveGuide('iptv', [row('a', minutes)]);
	await guide.loadHours('a');
	expect(api.getIptvEpgGrid).toHaveBeenCalledTimes(calls);
});

it('knows a channel picked from Favs that is not in the list', () => {
	const guide = new LiveGuide('iptv', [row('a')]);
	guide.know({ ...row('b'), key: 'fav:b' });
	guide.know(row('a', 10));
	expect(guide.rows.map((r) => [r.key, r.show!.end - NOW])).toEqual([
		['a', 55 * MIN],
		['b', 55 * MIN]
	]);
});
