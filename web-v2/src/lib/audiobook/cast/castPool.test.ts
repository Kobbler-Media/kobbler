import { describe, expect, it } from 'vitest';
import { poolLabel, poolNote } from './castPool.js';

describe('poolLabel', () => {
	it.each([
		['female', 'child', 'Girl'],
		['male', 'child', 'Boy'],
		['neutral', 'child', 'Child'],
		['female', 'young', 'Young woman'],
		['male', 'older', 'Older man'],
		['female', 'adult', 'Woman'],
		['neutral', 'adult', 'Adult'],
		['neutral', 'older', 'Older adult']
	] as const)('%s %s', (gender, age, want) => {
		expect(poolLabel(gender, age)).toBe(want);
	});
});

describe('poolNote', () => {
	it.each([
		[0, false, 'Nobody uses it yet'],
		[1, false, '1 speaks with it'],
		[4, true, '4 speak with it · voice ready']
	])('%i speakers, clip %s', (speakers, has_clip, want) => {
		expect(poolNote({ speakers, has_clip })).toBe(want);
	});
});
