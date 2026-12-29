import { describe, expect, it } from 'vitest';
import { dayPart, rulerMarks, rulerTime, rulerX, snapToNow } from './ruler.js';

const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime();
const now = at(24, 20, 42);
const from = at(23, 0);

describe('ruler', () => {
	it('puts an hour every 110 pixels and reads the same time back', () => {
		expect(rulerX(at(23, 2), from)).toBe(220);
		expect(rulerTime(rulerX(now, from), from)).toBe(now);
	});

	it.each([
		['at now', now, null],
		['six minutes away', now + 6 * 60_000, null],
		['eight minutes away', now + 8 * 60_000, now + 8 * 60_000],
		['earlier', now - 3_600_000, now - 3_600_000]
	])('snaps %s', (_, t, want) => expect(snapToNow(t, now)).toBe(want));

	it('marks quarter hours on screen, with the full hours named', () => {
		const marks = rulerMarks({ from: at(24, 20, 50), to: at(24, 21, 20) });
		expect(marks).toEqual([
			{ t: at(24, 21), hour: true },
			{ t: at(24, 21, 15), hour: false }
		]);
	});

	it.each([
		[now, 'Tonight'],
		[at(24, 9), 'This morning'],
		[at(24, 14), 'This afternoon'],
		[at(25, 2), 'Overnight'],
		[at(25, 7, 20), 'Tomorrow morning'],
		[at(25, 14), 'Tomorrow afternoon'],
		[at(25, 20), 'Tomorrow night'],
		[at(23, 20), 'Yesterday'],
		[at(27, 20), 'Sun 27 Dec']
	])('names the part of the day', (t, want) => expect(dayPart(t, now)).toBe(want));
});
