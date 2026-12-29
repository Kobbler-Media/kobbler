import { describe, expect, it } from 'vitest';
import type { UnifiedChapter } from '#lib/api/types.js';
import {
	chapterAt,
	chapterSources,
	chaptersFrom,
	chosenSources,
	fileOffsets,
	formatClock,
	locate,
	parseClock,
	progressPercent,
	totalOf
} from './timeline.js';

const ch = (id: string, file: string, start: number, source = 'embedded'): UnifiedChapter => ({
	id,
	chapter_index: 0,
	title: id,
	start_seconds: start,
	end_seconds: start + 10,
	file_id: file,
	file_path: '',
	global_start_seconds: start,
	global_end_seconds: start + 10,
	source
});

describe('timeline', () => {
	it.each([
		[[100, 50, 25], [0, 100, 150], 175],
		[[100, 0, 25], [0, 100, 100], 125],
		[[], [], 0]
	])('offsets and total of %j', (d, offsets, total) => {
		expect(fileOffsets(d)).toEqual(offsets);
		expect(totalOf(d)).toBe(total);
	});

	it.each([
		[[100, 50], 0, { index: 0, local: 0 }],
		[[100, 50], 99, { index: 0, local: 99 }],
		[[100, 50], 100, { index: 1, local: 0 }],
		[[100, 50], 149, { index: 1, local: 49 }],
		[[100, 50], 500, { index: 1, local: 50 }],
		[[100, 50], -5, { index: 0, local: 0 }],
		[[], 30, { index: 0, local: 30 }]
	])('locate(%j, %d)', (d, g, want) => {
		expect(locate(d, g)).toEqual(want);
	});

	it.each([
		[[100, 100], 0, 50, 25],
		[[100, 100], 1, 100, 100],
		[[], 0, 10, 0]
	])('progressPercent(%j, %d, %d) = %d', (d, i, l, want) => {
		expect(progressPercent(d, i, l)).toBe(want);
	});

	it('picks the chapter playing in the current file', () => {
		const list = [ch('a', 'f1', 0), ch('b', 'f1', 100), ch('c', 'f2', 0)];
		expect(chapterAt(list, 'f1', 50)?.id).toBe('a');
		expect(chapterAt(list, 'f1', 100)?.id).toBe('b');
		expect(chapterAt(list, 'f2', 5)?.id).toBe('c');
		expect(chapterAt(list, 'f3', 5)).toBeNull();
	});

	it('orders chapter sources best first and filters by them', () => {
		const list = [ch('a', 'f', 0, 'detected'), ch('b', 'f', 0, 'embedded'), ch('c', 'f', 0, 'odd')];
		expect(chapterSources(list)).toEqual(['embedded', 'detected', 'odd']);
		expect(chaptersFrom(list, ['embedded']).map((c) => c.id)).toEqual(['b']);
		expect(chaptersFrom(list, []).length).toBe(3);
	});

	it.each([
		['the best one at first', [], ['embedded', 'detected'], ['embedded']],
		['the best one when a chosen one has gone', ['odd'], ['detected'], ['detected']]
	])('shows %s', (_, chosen, available, want) =>
		expect(chosenSources(chosen, available)).toEqual(want)
	);
	it.each([
		['a choice that still holds', ['embedded'], ['embedded']],
		['nothing when there are no chapters', [], []]
	])('keeps %s as the same list, so nothing redraws', (_, chosen, available) =>
		expect(chosenSources(chosen, available)).toBe(chosen)
	);

	it.each([
		[0, '0:00'],
		[65, '1:05'],
		[3725, '1:02:05'],
		[NaN, '0:00'],
		[-1, '0:00']
	])('formatClock(%d) = %s', (s, want) => expect(formatClock(s)).toBe(want));

	it.each([
		['1:02:05', 3725],
		['1:05', 65],
		['42', 42],
		['1:5.5', 65.5],
		['', null],
		['a:10', null],
		['1:2:3:4', null]
	])('parseClock(%s) = %s', (t, want) => expect(parseClock(t)).toBe(want));
});
