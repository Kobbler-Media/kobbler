import { describe, expect, it } from 'vitest';
import {
	airState,
	canCatchUp,
	duration,
	fromIptv,
	fromTuner,
	hitsFromIptvSearch,
	hitsFromRows,
	iptvProgramme,
	minutesLabel,
	nowAndNext,
	progress,
	ticks,
	UNTITLED
} from './guide.js';
import { channel, programme } from './fixtures.js';

const T = (s: string) => Date.parse(`2026-12-17T${s}:00Z`);
const MIN = 60_000;

describe('ticks', () => {
	it('lists half-hour lines inside the window', () => {
		expect(ticks({ from: T('10:15'), to: T('11:30') })).toEqual([T('10:30'), T('11:00')]);
	});
});

describe('airState and progress', () => {
	const p = { start: T('10:00'), end: T('11:00') };
	it.each([
		[T('09:59'), 'future', 0],
		[T('10:30'), 'live', 50],
		[T('11:00'), 'past', 100]
	])('at %s', (now, state, pct) => {
		expect(airState(p, now)).toBe(state);
		expect(progress(p, now)).toBe(pct);
	});
});

const prog = (id: string, start: string, end: string) =>
	programme({ id, title: id, start: T(start), end: T(end) });

describe('nowAndNext', () => {
	const list = [
		prog('a', '09:00', '10:00'),
		prog('b', '10:00', '11:00'),
		prog('c', '11:00', '12:00')
	];
	it.each([
		[T('10:30'), 'b', 'c'],
		[T('08:00'), undefined, 'a'],
		[T('12:30'), undefined, undefined]
	])('at %s', (now, n, next) => {
		const r = nowAndNext(list, now);
		expect(r.now?.id).toBe(n);
		expect(r.next?.id).toBe(next);
	});
});

describe('canCatchUp', () => {
	const ch = (catchupDays: number | null) => channel({ source: 'iptv', catchupDays });
	const past = prog('p', '08:00', '09:00');
	it.each([
		['no archive', ch(null), past, T('10:00'), false],
		['aired, inside archive', ch(7), past, T('10:00'), true],
		['still live', ch(7), prog('l', '09:30', '10:30'), T('10:00'), false],
		['older than archive', ch(1), past, T('09:00') + 2 * 24 * 60 * MIN, false],
		['archive length unknown means a week', ch(0), past, T('10:00'), true]
	])('%s', (_, channel, p, now, want) => {
		expect(canCatchUp(p, channel, now)).toBe(want);
	});
});

describe('mapping', () => {
	it('maps a tuner guide row and sorts its entries', () => {
		const rows = fromTuner([
			{
				channel: {
					id: 'c1',
					name: 'ABC',
					lcn: 2,
					logo_url: null,
					network: null,
					alternate_ids: ['c1-sd']
				} as never,
				entries: [
					{
						id: 'e2',
						title: 'Later',
						start_time: '2026-12-17T11:00:00Z',
						end_time: '2026-12-17T12:00:00Z',
						episode_number: null,
						episode_title: null,
						synopsis: null,
						image_url: null,
						poster_url: 'p.jpg',
						genres: [],
						recording: null,
						series_id: null
					},
					{
						id: 'e1',
						title: 'Now',
						start_time: '2026-12-17T10:00:00Z',
						end_time: '2026-12-17T11:00:00Z',
						episode_number: 'S1E2',
						episode_title: 'Pilot',
						synopsis: 'x',
						image_url: 'i.jpg',
						poster_url: null,
						tint: { h: 20, s: 60 },
						tmdb: { media_type: 'movie', id: 1 },
						genres: ['Drama'],
						recording: { id: 'r', status: 'scheduled' },
						series_id: 'SH1'
					}
				] as never
			}
		]);
		expect(rows[0].channel).toEqual({
			id: 'c1',
			name: 'ABC',
			number: 2,
			logo: null,
			source: 'tuner',
			group: null,
			catchupDays: null,
			alternates: ['c1-sd']
		});
		expect(rows[0].programmes.map((p) => p.id)).toEqual(['e1', 'e2']);
		expect(rows[0].programmes[0]).toMatchObject({
			subtitle: 'S1E2 · Pilot',
			image: 'i.jpg',
			tint: { h: 20, s: 60 },
			genres: ['Movies', 'Drama'],
			recording: { id: 'r', status: 'scheduled' },
			seriesId: 'SH1'
		});
		expect(rows[0].programmes[1].image).toBe('p.jpg');
	});

	it('maps an IPTV grid row, naming untitled programmes', () => {
		const rows = fromIptv([
			{
				channel: {
					id: 'i1',
					name: 'BBC',
					icon_url: '/icon',
					category: 'news',
					has_catchup: true,
					catchup_days: 3
				},
				programs: [
					{
						id: 'p',
						channel_id: 'i1',
						title: null,
						description: 'd',
						start_time: '2026-12-17T10:00:00Z',
						stop_time: '2026-12-17T11:00:00Z',
						categories: ['news'],
						image_url: 'n.jpg',
						tint: { h: 1, s: 2 },
						tmdb: null
					}
				]
			},
			{
				channel: {
					id: 'i2',
					name: 'CNN',
					icon_url: null,
					category: null,
					has_catchup: false,
					catchup_days: null
				},
				programs: []
			}
		]);
		expect(rows[0].channel.catchupDays).toBe(3);
		expect(rows[1].channel.catchupDays).toBeNull();
		expect(rows[0].programmes[0]).toMatchObject({
			title: UNTITLED,
			synopsis: 'd',
			image: 'n.jpg',
			tint: { h: 1, s: 2 },
			genres: ['news']
		});
	});

	it.each([
		['No title available', null],
		['No Title Available', 'No description available'],
		['no information', ''],
		[null, null],
		['  ', null]
	])('leaves a gap for a slot that says only %j, %j', (title, description) => {
		expect(iptvProgramme({ title, description, categories: [] } as never)).toBeNull();
	});
	it.each(['No Time to Die', 'No Name on the Bullet', 'Nova'])('keeps %s', (title) => {
		expect(iptvProgramme({ title, description: null, categories: [] } as never)?.title).toBe(title);
	});
});

describe('minutesLabel', () => {
	it.each([
		[0, '0m'],
		[45, '45m'],
		[60, '1h'],
		[95, '1h 35m']
	])('%s', (m, want) => expect(minutesLabel(m)).toBe(want));
});

describe('duration', () => {
	it.each([
		[33, '33 min'],
		[120, '2 h'],
		[163, '2 h 43 min']
	])('%s', (m, want) => expect(duration(m * MIN)).toBe(want));
});

describe('search hits', () => {
	it('flattens rows soonest first', () => {
		const ch = channel();
		const hits = hitsFromRows([
			{ channel: ch, programmes: [prog('late', '12:00', '13:00')] },
			{ channel: { ...ch, id: 'd' }, programmes: [prog('early', '09:00', '10:00')] }
		]);
		expect(hits.map((h) => [h.programme.id, h.channel.id])).toEqual([
			['early', 'd'],
			['late', 'c']
		]);
	});
	it('names the channel on IPTV search results', () => {
		const hits = hitsFromIptvSearch([
			{
				id: 'p',
				channel_id: 'i1',
				channel_name: 'BBC',
				title: 'News',
				description: null,
				start_time: '2026-12-17T10:00:00Z',
				stop_time: '2026-12-17T11:00:00Z',
				categories: [],
				image_url: null,
				tint: null,
				tmdb: null
			}
		]);
		expect(hits[0].channel).toMatchObject({ id: 'i1', name: 'BBC', source: 'iptv', group: null });
	});
});
