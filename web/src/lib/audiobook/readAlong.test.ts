import { describe, expect, it } from 'vitest';
import { activeSegment, lastReached, paragraphs, scrollsByHand } from './readAlong.js';

const seg = (i: number, file: string, start: number, end: number) => ({
	id: String(i),
	file_id: file,
	segment_index: i,
	start_seconds: start,
	end_seconds: end,
	text: ''
});
const segs = [
	seg(0, 'a', 0, 5),
	seg(1, 'a', 5, 9),
	seg(2, 'a', 12, 20),
	seg(3, 'b', 0, 4),
	seg(4, 'b', 4, 8)
];

describe('activeSegment', () => {
	it.each([
		['a', 0, 0],
		['a', 6, 1],
		['a', 10, 1],
		['a', 11, -1],
		['a', 15, 2],
		['b', 5, 4],
		['b', 100, -1],
		['c', 1, -1],
		[null, 1, -1]
	])('file %s at %d -> %d', (f, t, want) => expect(activeSegment(segs, f, t)).toBe(want));
});

describe('scrollsByHand', () => {
	it.each([
		[{ type: 'wheel' }, true],
		[{ type: 'touchmove' }, true],
		[{ type: 'keydown', key: 'ArrowDown' }, true],
		[{ type: 'keydown', key: 'PageUp' }, true],
		[{ type: 'keydown', key: 'End' }, true],
		[{ type: 'keydown', key: 'Enter' }, false],
		[{ type: 'keydown', key: ' ' }, false],
		[{ type: 'keydown', key: 'Tab' }, false],
		[{ type: 'click' }, false]
	])('%o -> %s', (e, want) => expect(scrollsByHand(e)).toBe(want));
});

describe('paragraphs', () => {
	const at = (start: number, end = start + 1) => ({ start, end });
	const ch = (title: string | null, start: number) => ({ title, start });
	it.each([
		['nothing', [], [], []],
		['one run with no chapters', [at(0), at(1), at(2)], [], [{ heading: null, from: 0, to: 3 }]],
		[
			'a pause over two seconds starts a paragraph',
			[at(0), at(1), at(5)],
			[],
			[
				{ heading: null, from: 0, to: 2 },
				{ heading: null, from: 2, to: 3 }
			]
		],
		[
			'six lines at most',
			[0, 1, 2, 3, 4, 5, 6].map((t) => at(t)),
			[],
			[
				{ heading: null, from: 0, to: 6 },
				{ heading: null, from: 6, to: 7 }
			]
		],
		[
			'a chapter heads its first paragraph only',
			[at(0), at(1), at(10), at(11), at(15)],
			[ch('One', 0), ch('Two', 9.8)],
			[
				{ heading: 'One', from: 0, to: 2 },
				{ heading: 'Two', from: 2, to: 4 },
				{ heading: null, from: 4, to: 5 }
			]
		],
		[
			'a chapter starting mid-flow breaks the paragraph',
			[at(0), at(1), at(2)],
			[ch('A', 0), ch('B', 2)],
			[
				{ heading: 'A', from: 0, to: 2 },
				{ heading: 'B', from: 2, to: 3 }
			]
		],
		[
			'lines before the first chapter have no heading',
			[at(0), at(1), at(20)],
			[ch('Late', 19)],
			[
				{ heading: null, from: 0, to: 2 },
				{ heading: 'Late', from: 2, to: 3 }
			]
		],
		[
			'an untitled chapter gets its number',
			[at(0), at(30)],
			[ch(null, 0), ch(null, 29)],
			[
				{ heading: 'Chapter 1', from: 0, to: 1 },
				{ heading: 'Chapter 2', from: 1, to: 2 }
			]
		],
		[
			'a chapter with no lines in it is skipped',
			[at(0), at(50)],
			[ch('A', 0), ch('Empty', 20), ch('C', 49)],
			[
				{ heading: 'A', from: 0, to: 1 },
				{ heading: 'C', from: 1, to: 2 }
			]
		]
	])('%s', (_, lines, chapters, want) => expect(paragraphs(lines, chapters)).toEqual(want));
});

describe('lastReached', () => {
	const starts = [0, 5, 12, 20];
	it.each([
		[-1, -1],
		[0, 0],
		[4.9, 0],
		[11, 1],
		[12, 2],
		[99, 3]
	])('at %d -> %d', (t, want) => expect(lastReached(starts, t)).toBe(want));
	it('is -1 for an empty transcript', () => expect(lastReached([], 3)).toBe(-1));
});
