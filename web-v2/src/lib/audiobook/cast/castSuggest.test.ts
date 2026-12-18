import { describe, expect, it } from 'vitest';
import type { BookCastSuggestion } from '#lib/api/types.js';
import {
	changesSpeaker,
	existing,
	groupByTarget,
	jobOutcome,
	suggestionTarget,
	suggestionsOf
} from './castSuggest.js';
import { character } from './fixtures.js';

const s = (over: Partial<BookCastSuggestion>): BookCastSuggestion => ({
	segment_index: 1,
	span_start: 0,
	speaker: 'Ann',
	character_id: 'ann',
	reason: '',
	...over
});

describe('changesSpeaker', () => {
	it.each([
		['someone else in the cast', s({ character_id: 'tom' }), true],
		['a name the cast lacks', s({ character_id: null, speaker: 'Guard' }), true],
		['the same character', s({ character_id: 'ann' }), false],
		['a line the model cannot place', s({ character_id: null, speaker: 'unknown' }), false]
	])('%s', (_, sug, want) => {
		expect(changesSpeaker(sug, 'ann')).toBe(want);
	});
});

describe('existing', () => {
	const speakers = [character('Ann Smith', { aliases: ['Lizzy'] }), character('Tom')];
	it.each([
		['by name, any case', ' ann smith ', 'Ann Smith'],
		['by alias', 'lizzy', 'Ann Smith'],
		['nobody', 'Guard', undefined]
	])('%s', (_, name, want) => {
		expect(existing(speakers, name)?.name).toBe(want);
	});
});

describe('groupByTarget', () => {
	it('moves to a character by id and makes each new name once', () => {
		const got = groupByTarget([
			s({ span_start: 1, character_id: 'tom' }),
			s({ span_start: 2, character_id: null, speaker: 'Guard' }),
			s({ span_start: 3, character_id: null, speaker: 'guard' }),
			s({ span_start: 4, character_id: 'tom' })
		]);
		expect(got.map((g) => [suggestionTarget(g[0]), g.map((x) => x.span_start)])).toEqual([
			[{ id: 'tom' }, [1, 4]],
			[{ name: 'Guard' }, [2, 3]]
		]);
	});
});

describe('suggestionsOf', () => {
	it.each([
		['the job result', { result: { suggestions: [s({})] } }, 1],
		['no result', { result: null }, 0],
		['a malformed result', { result: { suggestions: 'x' } }, 0]
	])('%s', (_, job, n) => {
		expect(suggestionsOf(job)).toHaveLength(n);
	});
});

describe('jobOutcome', () => {
	it.each([
		['pending', 'waiting'],
		['running', 'waiting'],
		['completed', 'completed'],
		['failed', 'failed'],
		['cancelled', 'failed']
	])('%s', (status, want) => {
		expect(jobOutcome(status)).toBe(want);
	});
});
