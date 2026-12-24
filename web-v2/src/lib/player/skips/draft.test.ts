import { describe, expect, it } from 'vitest';
import type { SkipSegment } from '#lib/api/types.js';
import {
	adBreakChanges,
	exactClock,
	fileEdit,
	newSpan,
	parseClock,
	spanProblem,
	toSpans,
	type Span
} from './draft.js';

const seg = (
	segment_type: SkipSegment['segment_type'],
	start: number,
	end: number,
	source = 'fusion'
): SkipSegment => ({
	segment_type,
	start_seconds: start,
	end_seconds: end,
	source
});
const span = (type: Span['type'], start: number, end: number, id?: string): Span => ({
	key: start * 1000 + end,
	type,
	start,
	end,
	id
});

describe('toSpans', () => {
	it('keeps only the editable types, in time order', () => {
		const spans = toSpans(
			[seg('credits', 900, 1000), seg('intro', 10, 70), seg('ad_break', 300, 400)],
			['intro', 'credits']
		);
		expect(spans.map((s) => [s.type, s.start, s.end])).toEqual([
			['intro', 10, 70],
			['credits', 900, 1000]
		]);
		expect(new Set(spans.map((s) => s.key)).size).toBe(2);
	});
});

describe('parseClock', () => {
	it.each([
		['1:05', 65],
		['01:02:03', 3723],
		['90', 90],
		['  2:30.5 ', 150.5],
		['', null],
		['1:75', null],
		['a:10', null],
		['-5', null]
	])('%s', (text, want) => {
		expect(parseClock(text)).toBe(want);
	});
});

describe('spanProblem', () => {
	const intro = span('intro', 10, 70);
	it.each([
		['a good span', intro, [intro], 1000, null],
		['an end before the start', span('intro', 70, 10), [], 1000, 'It ends before it starts.'],
		['a zero-length span', span('intro', 10, 10), [], 1000, 'It ends before it starts.'],
		[
			'a span past the end',
			span('credits', 900, 1100),
			[],
			1000,
			'It runs past the end of the video.'
		],
		['an unknown duration', span('credits', 900, 1100), [], 0, null],
		[
			'an overlap with the same type',
			span('intro', 60, 90),
			[intro],
			1000,
			'It overlaps another intro.'
		],
		['an overlap with another type', span('recap', 60, 90), [intro], 1000, null]
	])('%s', (_name, s, all, duration, want) => {
		expect(spanProblem(s, [...all, s], duration)).toBe(want);
	});
});

describe('fileEdit', () => {
	const before = [span('intro', 10, 70), span('credits', 900, 1000)];
	it.each([
		['nothing changed', before, null],
		[
			'a moved intro sends only the intro',
			[span('intro', 12, 70), span('credits', 900, 1000)],
			{
				types: ['intro'],
				segments: [{ segment_type: 'intro', start_seconds: 12, end_seconds: 70 }]
			}
		],
		[
			'a deleted type is sent empty',
			[span('credits', 900, 1000)],
			{ types: ['intro'], segments: [] }
		],
		[
			'an added recap is sent alone',
			[...before, span('recap', 0, 8)],
			{ types: ['recap'], segments: [{ segment_type: 'recap', start_seconds: 0, end_seconds: 8 }] }
		],
		[
			'two credits spans travel together',
			[span('intro', 10, 70), span('credits', 900, 1000), span('credits', 1100, 1200)],
			{
				types: ['credits'],
				segments: [
					{ segment_type: 'credits', start_seconds: 900, end_seconds: 1000 },
					{ segment_type: 'credits', start_seconds: 1100, end_seconds: 1200 }
				]
			}
		]
	])('%s', (_name, after, want) => {
		expect(fileEdit(before, after)).toEqual(want);
	});
});

describe('adBreakChanges', () => {
	it('adds new breaks, patches moved ones and deletes removed ones', () => {
		const before = [
			span('ad_break', 100, 200, 'a'),
			span('ad_break', 500, 600, 'b'),
			span('ad_break', 900, 950, 'c')
		];
		const after = [
			span('ad_break', 100, 210, 'a'),
			span('ad_break', 700, 760),
			span('ad_break', 900, 950, 'c')
		];
		expect(adBreakChanges(before, after)).toEqual({
			add: [{ start: 700, end: 760 }],
			update: [{ id: 'a', start: 100, end: 210 }],
			remove: ['b']
		});
	});
});

describe('newSpan', () => {
	it.each([
		['starts at the playhead', 'intro', 120, 3000, [120, 180]],
		['stops at the end of the video', 'credits', 2980, 3000, [2980, 3000]],
		[
			'backs off when the playhead is at the very end',
			'post_credits_scene',
			3000,
			3000,
			[2940, 3000]
		]
	] as const)('%s', (_name, type, at, duration, [start, end]) => {
		const s = newSpan(type, at, duration);
		expect([s.type, s.start, s.end]).toEqual([type, start, end]);
	});
});

it.each([
	[268, '4:28'],
	[268.5, '4:28.5'],
	[59.97, '1:00'],
	[0, '0:00']
])('writes %d as %s, which reads back the same', (t, text) => {
	expect(exactClock(t)).toBe(text);
	expect(parseClock(text)).toBeCloseTo(t, 0);
});
