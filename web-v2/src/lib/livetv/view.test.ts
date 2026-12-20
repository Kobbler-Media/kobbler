import { describe, expect, it } from 'vitest';
import { dayAnchor, dayId, dayOptions, guideSpan, pickSource, readView } from './view.js';

const now = new Date(2026, 11, 20, 14, 10).getTime();

describe('readView', () => {
	it.each([
		[null, true, null, 'now'],
		[null, false, null, 'guide'],
		['guide', true, null, 'guide'],
		['foryou', false, null, 'foryou'],
		['nope', true, null, 'now'],
		[null, true, 'c1', 'guide']
	] as const)('%s phone=%s channel=%s -> %s', (asked, phone, channel, view) =>
		expect(readView(asked, phone, channel)).toBe(view)
	);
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
