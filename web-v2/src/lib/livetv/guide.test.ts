import { describe, expect, it } from 'vitest';
import {
	airState,
	canCatchUp,
	fromIptv,
	fromTuner,
	hitsFromIptvSearch,
	hitsFromRows,
	guideWindow,
	minutesLabel,
	nowAndNext,
	place,
	progress,
	shiftWindow,
	ticks,
	UNTITLED,
	type GuideChannel,
	type GuideProgramme
} from './guide.js';

const T = (s: string) => Date.parse(`2026-12-17T${s}:00Z`);
const MIN = 60_000;

describe('guideWindow', () => {
	it.each([
		['10:00', '09:30'],
		['10:14', '09:30'],
		['10:31', '10:00'],
		['10:59', '10:00']
	])('anchor %s opens at %s', (anchor, open) => {
		const w = guideWindow(T(anchor), 4);
		expect(w.from).toBe(T(open));
		expect(w.to - w.from).toBe(4 * 60 * MIN);
	});

	it('shifts both edges', () => {
		const w = shiftWindow({ from: T('10:00'), to: T('12:00') }, -3);
		expect([w.from, w.to]).toEqual([T('07:00'), T('09:00')]);
	});
});

describe('ticks', () => {
	it('lists half-hour lines inside the window', () => {
		expect(ticks({ from: T('10:15'), to: T('11:30') })).toEqual([T('10:30'), T('11:00')]);
	});
});

describe('place', () => {
	const w = { from: T('10:00'), to: T('12:00') };
	it.each([
		['inside', T('10:30'), T('11:00'), { left: 150, width: 150 }],
		['clipped left', T('09:00'), T('10:30'), { left: 0, width: 150 }],
		['clipped right', T('11:30'), T('13:00'), { left: 450, width: 150 }],
		['before', T('08:00'), T('09:00'), null],
		['after', T('12:00'), T('13:00'), null]
	])('%s', (_, start, end, want) => {
		expect(place({ start, end }, w, 5)).toEqual(want);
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

const prog = (id: string, start: string, end: string): GuideProgramme => ({
	id,
	channelId: 'c',
	title: id,
	subtitle: null,
	synopsis: null,
	start: T(start),
	end: T(end),
	image: null,
	genres: [],
	recording: null,
	seriesId: null
});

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
	const ch = (days: number | null): GuideChannel => ({
		id: 'c',
		name: 'C',
		number: null,
		logo: null,
		source: 'iptv',
		catchupDays: days
	});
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
				channel: { id: 'c1', name: 'ABC', lcn: 2, logo_url: null } as never,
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
			catchupDays: null
		});
		expect(rows[0].programmes.map((p) => p.id)).toEqual(['e1', 'e2']);
		expect(rows[0].programmes[0]).toMatchObject({
			subtitle: 'S1E2 · Pilot',
			image: 'i.jpg',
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
						categories: ['news']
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
			genres: ['news']
		});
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

describe('search hits', () => {
	it('flattens rows soonest first', () => {
		const ch = {
			id: 'c',
			name: 'C',
			number: null,
			logo: null,
			source: 'tuner' as const,
			catchupDays: null
		};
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
				categories: []
			}
		]);
		expect(hits[0].channel).toMatchObject({ id: 'i1', name: 'BBC', source: 'iptv' });
	});
});
