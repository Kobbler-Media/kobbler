import { describe, expect, it } from 'vitest';
import { moveTo, typedMatch } from './choice.js';

describe('moveTo', () => {
	it.each([
		['ArrowDown', 0, 1],
		['ArrowDown', 19, 19],
		['ArrowUp', 0, 0],
		['PageDown', 3, 11],
		['PageUp', 3, 0],
		['Home', 5, 0],
		['End', 5, 19],
		['a', 5, null]
	])('%s from %i', (key, at, want) => expect(moveTo(key, at, 20)).toBe(want));
});

describe('typedMatch', () => {
	const labels = ['Any genre', 'Action', 'Comedy', 'Crime', 'Drama'];
	it.each([
		['d', 0, 4],
		['c', 0, 2],
		['c', 2, 3],
		['cc', 2, 3],
		['cr', 2, 3],
		['a', 4, 0],
		['x', 0, null]
	])('"%s" from %i', (typed, at, want) => expect(typedMatch(labels, typed, at)).toBe(want));
});
