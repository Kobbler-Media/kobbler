import { describe, expect, it } from 'vitest';
import {
	dayTag,
	episodeLabel,
	formatBytes,
	formatLeft,
	formatRuntime,
	joinMeta
} from './format.js';

describe('format', () => {
	it.each([
		[30, '1m left'],
		[18 * 60, '18m left'],
		[74 * 60, '1h 14m left']
	])('formatLeft(%i)', (s, out) => expect(formatLeft(s)).toBe(out));

	it.each([
		[null, ''],
		[45, '45m'],
		[150, '2h 30m']
	])('formatRuntime(%s)', (m, out) => expect(formatRuntime(m)).toBe(out));

	const now = new Date(2026, 11, 17, 10);
	it.each([
		[new Date(2026, 11, 17, 1).toISOString(), 'Today'],
		[new Date(2026, 11, 16, 23).toISOString(), 'Yesterday'],
		[new Date(2026, 11, 15, 12).toISOString(), 'Tue'],
		[new Date(2026, 11, 8, 12).toISOString(), '8 Dec']
	])('dayTag(%s)', (iso, out) => expect(dayTag(iso, now)).toBe(out));

	it('formatBytes', () => {
		expect(formatBytes(1536)).toBe('1.5 KB');
		expect(formatBytes(4.2 * 1024 ** 3)).toBe('4.2 GB');
	});

	it('joinMeta drops empties', () => {
		expect(joinMeta(2026, '', null, 'Movie')).toBe('2026 · Movie');
	});
});

describe('episodeLabel', () => {
	it.each([
		['S01E05 - Fast Greens', 'S1 E5 · Fast Greens'],
		['S12E101 - X', 'S12 E101 · X'],
		['S06E03-E04 - Double', 'S6 E3–E4 · Double'],
		['S02E01', 'S2 E1'],
		['Practice 1', 'Practice 1'],
		[null, undefined]
	])('%s', (input, out) => expect(episodeLabel(input)).toBe(out));
});
