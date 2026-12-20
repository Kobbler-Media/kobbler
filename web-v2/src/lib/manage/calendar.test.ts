import { describe, expect, it } from 'vitest';
import {
	byDate,
	comingLabel,
	dayName,
	monthGrid,
	relativeDay,
	shiftDate,
	shiftMonth,
	stillToCome,
	viewRange,
	weekOf
} from './calendar.js';

describe('monthGrid', () => {
	it('December 2026 starts on Tuesday, pads Monday 30 Nov, ends Sunday 3 Jan', () => {
		const g = monthGrid(2026, 11, '2026-12-17');
		expect(g[0][0]).toMatchObject({ date: '2026-11-30', inMonth: false });
		expect(g[0][1]).toMatchObject({ date: '2026-12-01', inMonth: true });
		expect(g.at(-1)!.at(-1)!.date).toBe('2027-01-03');
		expect(
			g
				.flat()
				.filter((d) => d.today)
				.map((d) => d.date)
		).toEqual(['2026-12-17']);
		expect(g.every((w) => w.length === 7)).toBe(true);
	});
	it('February 2027 fits four weeks', () => {
		expect(monthGrid(2027, 1).length).toBe(4);
	});
});

describe('weekOf', () => {
	it.each([
		['2026-12-17', '2026-12-14', '2026-12-20'],
		['2026-12-14', '2026-12-14', '2026-12-20'],
		['2026-12-20', '2026-12-14', '2026-12-20'],
		['2027-01-01', '2026-12-28', '2027-01-03']
	])('%s', (d, first, last) => {
		const w = weekOf(d);
		expect([w[0].date, w[6].date]).toEqual([first, last]);
	});
});

describe('viewRange', () => {
	it.each([
		['month', '2026-12-17', { from: '2026-11-30', to: '2027-01-04' }],
		['list', '2026-12-17', { from: '2026-12-01', to: '2027-01-01' }],
		['list', '2028-02-10', { from: '2028-02-01', to: '2028-03-01' }],
		['week', '2026-12-17', { from: '2026-12-14', to: '2026-12-21' }]
	] as const)('%s %s', (v, d, out) => expect(viewRange(v, d)).toEqual(out));
});

describe('shift', () => {
	it.each([
		[shiftDate('2026-12-30', 7), '2027-01-06'],
		[shiftMonth('2026-12-17', 1), '2027-01-01'],
		[shiftMonth('2026-01-31', -1), '2025-12-01']
	])('%s', (a, b) => expect(a).toBe(b));
});

describe('byDate', () => {
	const it1 = {
		id: '1',
		media_type: 'tv',
		date: '2026-12-17',
		title: 'a',
		subtitle: null,
		image_url: null,
		link: '/',
		in_library: false,
		watched: false
	} as const;
	const it2 = { ...it1, id: '2', media_type: 'movie', date: '2026-12-17T20:00:00Z' } as const;
	it('groups by day and filters kinds', () => {
		expect(byDate([it1, it2], new Set()).get('2026-12-17')?.length).toBe(2);
		expect(
			byDate([it1, it2], new Set(['movie']))
				.get('2026-12-17')
				?.map((x) => x.id)
		).toEqual(['2']);
	});
});

describe('day labels', () => {
	const today = '2026-12-31';
	it.each([
		['2026-12-30', 'Yesterday', 'Yesterday'],
		['2026-12-31', 'Today', 'Today'],
		['2027-01-01', 'Tomorrow', 'Tomorrow'],
		['2027-01-01T20:00:00Z', 'Tomorrow', 'Tomorrow'],
		['2027-01-04', null, 'Mon'],
		['2027-01-07', null, '7 Jan 2027'],
		['2026-11-08', null, '8 Nov']
	])('%s', (d, rel, coming) => {
		expect(relativeDay(d, today)).toBe(rel);
		expect(comingLabel(d, today)).toBe(coming);
	});
	it('names a day', () => {
		expect(dayName('2026-12-19')).toBe('Saturday 19 December');
		expect(dayName('2026-12-19', 'short')).toBe('Sat 19 Dec');
	});
});

describe('stillToCome', () => {
	const item = (id: string, date: string, over = {}) => ({
		id,
		media_type: 'tv' as const,
		date,
		title: id,
		subtitle: null,
		image_url: null,
		link: '/',
		in_library: false,
		watched: false,
		...over
	});
	it('drops what is here, seen or already aired, soonest first', () => {
		const out = stillToCome(
			[
				item('later', '2026-12-22'),
				item('have', '2026-12-21', { in_library: true }),
				item('seen', '2026-12-21', { watched: true }),
				item('aired', '2026-12-18'),
				item('today', '2026-12-19')
			],
			'2026-12-19'
		);
		expect(out.map((i) => i.id)).toEqual(['today', 'later']);
	});
});
