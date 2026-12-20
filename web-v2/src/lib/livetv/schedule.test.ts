import { describe, expect, it } from 'vitest';
import { byDay, catchUpItems, slotProblem, toLocalInput } from './schedule.js';
import type { GuideChannel, GuideProgramme } from './guide.js';

const H = 3_600_000;
const base = new Date(2026, 11, 17, 12, 0).getTime();

describe('byDay', () => {
	it('starts a new group when the day changes', () => {
		const items = [base - 26 * H, base, base + H, base + 25 * H];
		expect(byDay(items, (t) => t, base).map((g) => [g.label, g.items.length])).toEqual([
			['Yesterday', 1],
			['Today', 2],
			['Tomorrow', 1]
		]);
	});
});

describe('catchUpItems', () => {
	const ch = (id: string, days: number | null): GuideChannel => ({
		id,
		name: id,
		number: null,
		logo: null,
		source: 'iptv',
		group: null,
		catchupDays: days
	});
	const p = (id: string, end: number): GuideProgramme => ({
		id,
		channelId: 'x',
		title: id,
		subtitle: null,
		synopsis: null,
		start: end - H,
		end,
		image: null,
		genres: [],
		recording: null,
		seriesId: null
	});
	it('keeps aired programmes on archive channels, newest first', () => {
		const out = catchUpItems(
			[
				{
					channel: ch('a', 7),
					programmes: [p('old', base - 5 * H), p('recent', base - H), p('live', base + H)]
				},
				{ channel: ch('b', null), programmes: [p('noarchive', base - H)] }
			],
			base
		);
		expect(out.map((h) => h.programme.id)).toEqual(['recent', 'old']);
	});
});

describe('toLocalInput', () => {
	it('formats local wall time', () => {
		expect(toLocalInput(new Date(2026, 0, 5, 7, 3).getTime())).toBe('2026-01-05T07:03');
	});
});

describe('slotProblem', () => {
	const ok = { channelId: 'c', title: 'News', start: '2026-12-17T10:00', end: '2026-12-17T11:00' };
	it.each([
		['valid', ok, null],
		['no channel', { ...ok, channelId: '' }, 'Pick a channel.'],
		['blank title', { ...ok, title: '  ' }, 'Give the recording a title.'],
		['no times', { ...ok, start: '' }, 'Set a start and an end time.'],
		['backwards', { ...ok, end: '2026-12-17T09:00' }, 'The end has to be after the start.'],
		['too long', { ...ok, end: '2026-12-18T10:00' }, 'A recording can be at most 12 hours long.']
	])('%s', (_, d, want) => expect(slotProblem(d)).toBe(want));
});
