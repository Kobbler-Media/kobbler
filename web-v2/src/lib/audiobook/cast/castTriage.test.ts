import { describe, expect, it } from 'vitest';
import type { BookCastExchange, BookCastUnattributedLine } from '#lib/api/types.js';
import {
	answerOptions,
	exchangeAnswers,
	nextOpen,
	progress,
	reopenOf,
	scenes,
	sharedName,
	swapExchange
} from './castTriage.js';
import { character } from './fixtures.js';

function line(
	segment_index: number,
	over: Partial<BookCastUnattributedLine> = {}
): BookCastUnattributedLine {
	return {
		segment_index,
		span_start: 0,
		span_end: 10,
		chapter_index: 0,
		chapter_title: null,
		speaker: null,
		cue: null,
		text: 'Hello',
		context: null,
		...over
	};
}

describe('nextOpen', () => {
	const lines = [line(1), line(2), line(3)];
	it.each([
		['1:0', [], '2:0'],
		['3:0', [], '1:0'],
		['1:0', ['2:0'], '3:0'],
		['1:0', ['2:0', '3:0'], '1:0'],
		['1:0', ['1:0', '2:0', '3:0'], null],
		[null, [], '1:0']
	])('after %s, with %j done, is %s', (from, done, want) => {
		expect(nextOpen(lines, from, new Set(done))).toBe(want);
	});
});

describe('answerOptions', () => {
	const ann = character('Ann');
	const tom = character('Tom');
	it('numbers the guesses, marks the first best, and ends with the narrator', () => {
		const got = answerOptions(
			[
				{ character_id: 'Ann', name: 'Ann', reason: 'Named next to the line' },
				{ character_id: 'Tom', name: 'Tom', reason: 'In this conversation' }
			],
			[ann, tom]
		);
		expect(got.map((o) => [o.key, o.name, o.best, o.character_id])).toEqual([
			['1', 'Ann', true, 'Ann'],
			['2', 'Tom', false, 'Tom'],
			['3', 'Narrator', false, null]
		]);
		expect(got[2].reason).toBe('Reads it as part of the story');
	});
	it('drops guesses for characters no longer in the cast and keeps at most nine keys', () => {
		const many = Array.from({ length: 12 }, (_, i) => character(`C${i}`));
		const got = answerOptions(
			[
				{ character_id: 'gone', name: 'Gone', reason: '' },
				...many.map((c) => ({ character_id: c.id, name: c.name, reason: '' }))
			],
			many
		);
		expect(got.some((o) => o.name === 'Gone')).toBe(false);
		expect(got.length).toBe(9);
		expect(got.at(-1)?.name).toBe('Narrator');
	});
});

describe('exchange', () => {
	const ex: BookCastExchange = {
		lines: [
			{ segment_index: 5, span_start: 0, character_id: 'A' },
			{ segment_index: 6, span_start: 0, character_id: 'B' },
			{ segment_index: 7, span_start: 0, character_id: 'A' }
		],
		note: ''
	};
	it('swaps the two speakers', () => {
		expect(swapExchange(ex).lines.map((l) => l.character_id)).toEqual(['B', 'A', 'B']);
	});
	it('answers each line of it', () => {
		expect(exchangeAnswers(ex)).toEqual([
			{ segment_index: 5, span_start: 0, character_id: 'A' },
			{ segment_index: 6, span_start: 0, character_id: 'B' },
			{ segment_index: 7, span_start: 0, character_id: 'A' }
		]);
	});
});

describe('reopenOf', () => {
	it('puts the line back as the first read left it', () => {
		expect(reopenOf(line(4, { span_start: 9, speaker: 'Sadeas' }))).toEqual({
			segment_index: 4,
			span_start: 9,
			reopen: { speaker: 'Sadeas' }
		});
	});
});

describe('sharedName', () => {
	const unattached = [
		{ speaker: 'Sadeas', lines: 4 },
		{ speaker: 'Guard', lines: 1 }
	];
	it.each([
		['sadeas', { speaker: 'Sadeas', lines: 4 }],
		['Guard', null],
		[null, null],
		['Ann', null]
	])('%s', (speaker, want) => {
		expect(sharedName(line(1, { speaker }), unattached)).toEqual(want);
	});
});

describe('scenes', () => {
	it('keeps a chapter together and starts a new scene after a long gap', () => {
		const got = scenes([
			line(10, { chapter_index: 2, chapter_title: 'The Ball' }),
			line(11, { chapter_index: 2 }),
			line(40, { chapter_index: 2 }),
			line(41, { chapter_index: 3 })
		]);
		expect(got.map((s) => [s.title, s.lines.map((l) => l.segment_index)])).toEqual([
			['The Ball', [10, 11]],
			['Chapter 3', [40]],
			['Chapter 4', [41]]
		]);
	});
});

describe('progress', () => {
	it.each([
		[0, 0, { total: 0, pct: 0 }],
		[38, 374, { total: 412, pct: 9 }],
		[10, 0, { total: 10, pct: 100 }]
	])('%i answered, %i open', (answered, open, want) => {
		expect(progress(answered, open)).toEqual(want);
	});
});
