import { describe, expect, it } from 'vitest';
import { day, int, list, text } from './fields.js';

describe('field parsers', () => {
	it.each([
		['  a ', 'a'],
		['   ', undefined],
		[null, undefined]
	])('text %o', (s, want) => expect(text(s)).toBe(want));
	it.each([
		['12', 12],
		['', undefined],
		['1.5', undefined],
		['x', undefined],
		[3, 3]
	])('int %o', (s, want) => expect(int(s)).toBe(want));
	it('list', () => expect(list(' Drama, ,Comedy ')).toEqual(['Drama', 'Comedy']));
	it.each([
		['2020-01-02', '2020-01-02'],
		['2020-01-02T00:00:00Z', '2020-01-02'],
		['soon', undefined],
		['', undefined]
	])('day %o', (s, want) => expect(day(s)).toBe(want));
});
