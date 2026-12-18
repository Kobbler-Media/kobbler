import { describe, expect, it } from 'vitest';
import type { BookCastText } from '#lib/api/types.js';
import { alternation, isOpen, legend, pageBreaks, paraLabels, type TextLine } from './castPages.js';
import { character } from './fixtures.js';

function tl(segment_index: number, over: Partial<TextLine> = {}): TextLine {
	return {
		segment_index,
		span_start: 0,
		span_end: 5,
		chapter_index: 0,
		speaker: null,
		character_id: null,
		cue: null,
		source: 'gemma',
		not_speech: false,
		...over
	};
}

const eli = character('Eli');
const dar = character('Dar');
const nar = character('Narrator', { narrator: true });
const byId = new Map([eli, dar, nar].map((c) => [c.id, c]));

describe('isOpen', () => {
	it.each([
		[tl(1), true],
		[tl(1, { source: 'user' }), false],
		[tl(1, { not_speech: true }), false],
		[tl(1, { character_id: 'Eli' }), false]
	])('%#', (l, want) => {
		expect(isOpen(l)).toBe(want);
	});
});

describe('pageBreaks', () => {
	const paras = (lens: number[]): BookCastText['paragraphs'] =>
		lens.map((n, i) => ({ segment_index: i, chapter_index: 0, text: 'x'.repeat(n) }));
	it.each([
		[[], 100, []],
		[[40, 40, 40], 100, [0, 2]],
		[[200, 10], 100, [0, 1]],
		[[10, 10, 10], 100, [0]]
	])('%j at %i', (lens, budget, want) => {
		expect(pageBreaks(paras(lens), budget)).toEqual(want);
	});
});

describe('paraLabels', () => {
	it('names each speaker once, in order, with open lines as Who?', () => {
		const got = paraLabels(
			[
				tl(1, { character_id: 'Eli' }),
				tl(1, { span_start: 9 }),
				tl(1, { span_start: 20, character_id: 'Eli' }),
				tl(1, { span_start: 30, source: 'user' })
			],
			byId
		);
		expect(got.map((l) => [l.key, l.name])).toEqual([
			['Eli', 'Eli'],
			['open', 'Who?'],
			['narration', 'Narrator']
		]);
	});
});

describe('legend', () => {
	it('counts each speaker on the page, most first, and the open lines apart', () => {
		const got = legend(
			[
				tl(1, { character_id: 'Dar' }),
				tl(2, { character_id: 'Eli' }),
				tl(3, { character_id: 'Eli' }),
				tl(4),
				tl(5, { character_id: 'Narrator' })
			],
			byId
		);
		expect(got.speakers.map((s) => [s.id, s.count])).toEqual([
			['Eli', 2],
			['Dar', 1]
		]);
		expect(got.open).toBe(1);
	});
});

describe('alternation', () => {
	const page = [
		tl(1, { character_id: 'Dar' }),
		tl(2),
		tl(3),
		tl(4),
		tl(6),
		tl(7, { character_id: 'Eli' })
	];
	it('alternates the run of open lines after the answer with the other person in the talk', () => {
		expect(alternation(page, '2:0', 'Eli')).toEqual([
			{ segment_index: 3, span_start: 0, character_id: 'Dar' },
			{ segment_index: 4, span_start: 0, character_id: 'Eli' }
		]);
	});
	it('takes the next speaker as the other person when nobody else spoke before', () => {
		const lines = [tl(1, { character_id: 'Eli' }), tl(2), tl(3), tl(4, { character_id: 'Dar' })];
		expect(alternation(lines, '2:0', 'Eli')).toEqual([
			{ segment_index: 3, span_start: 0, character_id: 'Dar' }
		]);
	});
	it.each([
		['the narrator', null],
		['someone with nobody else talking before', 'Dar']
	])('nothing for %s', (_, picked) => {
		const got =
			picked === 'Dar'
				? alternation([tl(2), tl(3)], '2:0', 'Dar')
				: alternation(page, '2:0', picked);
		expect(got).toEqual([]);
	});
});
