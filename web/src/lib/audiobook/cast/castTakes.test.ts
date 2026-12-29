import { describe, expect, it } from 'vitest';
import { approval, freshTakes, isDesigned, voiceTitle } from './castTakes.js';
import { voice } from './fixtures.js';

const line = { segment_index: 3, span_start: 12, chapter_index: 0, text: 'Hi', cue: null };

describe('freshTakes', () => {
	it('makes unrendered takes with whole seeds', () => {
		const takes = freshTakes(2, () => 0.5);
		expect(takes).toEqual([
			{ seed: 1_073_741_823, url: null, error: null },
			{ seed: 1_073_741_823, url: null, error: null }
		]);
	});
});

describe('approval', () => {
	const take = { seed: 7, url: 'blob:x', error: null };
	it.each([
		[
			'a take approves its seed on its line',
			take,
			line,
			true,
			{ segment_index: 3, span_start: 12, seed: 7, with_cue: true }
		],
		['no take approves the voice as it is', null, line, false, {}],
		['a take with no line approves as it is', take, null, false, {}]
	])('%s', (_, t, l, cue, want) => {
		expect(approval(t, l, cue)).toEqual(want);
	});
});

describe('isDesigned', () => {
	it.each([
		['its own design', voice({ preset_id: 'd', design_preset_id: 'd' }), true],
		['a preset of the owner', voice({ preset_id: 'mine', design_preset_id: 'd' }), false],
		['no voice yet', voice({ preset_id: null, design_preset_id: null }), false]
	])('%s', (_, v, want) => {
		expect(isDesigned(v)).toBe(want);
	});
});

describe('voiceTitle', () => {
	it.each([
		[0, 'Voice'],
		[4, 'Voice from chapter 5']
	])('from chapter index %i', (from, want) => {
		expect(voiceTitle(voice({ from_chapter: from }))).toBe(want);
	});
});
