import { describe, expect, it } from 'vitest';
import { bars, parsePeaks, timeAt } from './peaks.js';

const buf = (bytes: number[]) => new Uint8Array(bytes).buffer;

describe('parsePeaks', () => {
	it('reads the version 1 header and min/max pairs', () => {
		const p = parsePeaks(buf([1, 2, 0xf6, 10, 0xec, 20]))!;
		expect(p.perSecond).toBe(2);
		expect(p.loudest).toBe(20);
		expect([...p.data]).toEqual([-10, 10, -20, 20]);
	});
	it('keeps a silent file silent', () => expect(parsePeaks(buf([1, 4, 0, 0]))!.loudest).toBe(1));
	it.each([
		['empty', []],
		['another version', [2, 10, 0, 0]],
		['no rate', [1, 0, 0, 0]]
	])('refuses %s', (_, bytes) => expect(parsePeaks(buf(bytes))).toBeNull());
});

describe('bars', () => {
	// One pair a second, loudness rising with time: second n peaks at n.
	const peaks = {
		perSecond: 1,
		loudest: 128,
		data: new Int8Array([0, 0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5])
	};
	it.each([
		['a window inside the file', 2, 4, 2, [3 / 128, 5 / 128]],
		['the loudest pair in each bar', 0, 6, 3, [1 / 128, 3 / 128, 5 / 128]],
		['silence before the start of the file', -2, 4, 2, [null, 1 / 128]],
		['silence past its end', 5, 4, 2, [5 / 128, null]]
	])('%s', (_, from, span, n, want) => expect(bars(peaks, from, span, n)).toEqual(want));
	it('scales a quiet recording to its loudest moment', () =>
		expect(bars({ ...peaks, loudest: 5 }, 4, 2, 2)).toEqual([4 / 5, 1]));
});

describe('timeAt', () => {
	it.each([
		[0.5, 30],
		[0, 20],
		[1, 40],
		[-0.2, 20],
		[0.25, 25]
	])('at %d of a 20s window from 20s', (frac, want) =>
		expect(timeAt(20, 20, frac, 100)).toBe(want)
	);
	it('stays inside the file', () => {
		expect(timeAt(-10, 20, 0, 100)).toBe(0);
		expect(timeAt(90, 20, 1, 100)).toBe(100);
	});
	it('rounds to a tenth of a second', () => expect(timeAt(0, 10, 0.12345, 100)).toBe(1.2));
});
