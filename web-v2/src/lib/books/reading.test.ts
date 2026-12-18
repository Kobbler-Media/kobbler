import { describe, expect, it } from 'vitest';
import { formatMinutes, parseWhole, ratingPayload, readingLabel, readLabel } from './reading.js';

describe('readLabel', () => {
	it.each([
		[null, 'Read'],
		[{ status: null, progress_percent: null }, 'Read'],
		[{ status: 'reading', progress_percent: 0.4 }, 'Read'],
		[{ status: 'reading', progress_percent: 41.6 }, 'Continue · 42%'],
		[{ status: null, progress_percent: 100 }, 'Read'],
		[{ status: 'finished', progress_percent: 100 }, 'Read again']
	] as const)('%j -> %s', (r, out) => expect(readLabel(r)).toBe(out));
});

describe('readingLabel', () => {
	it.each([
		['want_to_read', 'Want to read'],
		['finished', 'Finished'],
		[null, 'Not started']
	] as const)('%s', (s, out) => expect(readingLabel(s)).toBe(out));
});

describe('ratingPayload', () => {
	it.each([
		[null, 0],
		[3, 3],
		[7, 5],
		[0.4, 1]
	])('%s -> %s', (s, out) => expect(ratingPayload(s)).toBe(out));
});

describe('parseWhole', () => {
	it.each<[string | number, number | null]>([
		['42', 42],
		[' 0 ', 0],
		['100', 100],
		['101', null],
		['-1', null],
		['4.5', null],
		['', null],
		['abc', null],
		[7, 7]
	])('%j -> %s', (v, out) => expect(parseWhole(v, 0, 100)).toBe(out));
});

describe('formatMinutes', () => {
	it.each([
		[null, ''],
		[45, '45m read'],
		[135, '2h 15m read']
	])('%s', (m, out) => expect(formatMinutes(m)).toBe(out));
});
