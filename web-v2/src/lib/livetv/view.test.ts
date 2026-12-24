import { describe, expect, it } from 'vitest';
import { dayAnchor, dayId, dayOptions, guideSpan, jumps, pickSource, readView } from './view.js';

const now = new Date(2026, 11, 20, 14, 10).getTime();

describe('readView', () => {
	it.each([
		[null, 'tuner', null, 'guide'],
		['browse', 'tuner', null, 'guide'],
		[null, 'iptv', null, 'browse'],
		['nope', 'iptv', null, 'browse'],
		['guide', 'iptv', null, 'guide'],
		[null, 'iptv', 'c1', 'guide']
	] as const)('%s source=%s channel=%s -> %s', (asked, source, channel, view) =>
		expect(readView(asked, source, channel)).toBe(view)
	);
});

describe('jumps', () => {
	const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime();
	it.each([
		[
			at(24, 20, 42),
			[
				['Late', at(24, 23)],
				['Morning', at(25, 7)]
			]
		],
		[
			at(24, 10),
			[
				['Tonight', at(24, 19)],
				['Late', at(24, 23)]
			]
		],
		[
			at(24, 2),
			[
				['Morning', at(24, 7)],
				['Tonight', at(24, 19)]
			]
		],
		[
			at(24, 22, 30),
			[
				['Morning', at(25, 7)],
				['Tonight', at(25, 19)]
			]
		]
	])('at %s', (t, want) => expect(jumps(t).map((j) => [j.label, j.t])).toEqual(want));
});

describe('pickSource', () => {
	it.each([
		['iptv', true, true, 'iptv'],
		['iptv', true, false, 'tuner'],
		['tuner', false, true, 'iptv'],
		[null, true, true, 'tuner'],
		[null, false, true, 'iptv'],
		[null, false, false, null]
	] as const)('%s tuner=%s iptv=%s -> %s', (asked, tuner, iptv, source) =>
		expect(pickSource(asked, { tuner, iptv })).toBe(source)
	);
});

describe('days', () => {
	it('runs from yesterday to a week ahead', () => {
		const days = dayOptions(now);
		expect(days.slice(0, 3).map((d) => d.label)).toEqual(['Yesterday', 'Today', 'Tomorrow']);
		expect(days.at(-1)?.id).toBe('2026-12-27');
		expect(guideSpan(now)).toEqual({
			from: new Date(2026, 11, 19).getTime(),
			to: new Date(2026, 11, 28).getTime()
		});
	});
	it.each([
		[null, now],
		['2026-12-20', now],
		['2026-12-22', new Date(2026, 11, 22, 18).getTime()],
		['1999-01-01', now],
		['rubbish', now]
	])('opens %s', (id, at) => expect(dayAnchor(id, now)).toBe(at));
	it('names a day in local time', () =>
		expect(dayId(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05'));
});
