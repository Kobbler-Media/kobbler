import { describe, expect, it } from 'vitest';
import { counted, someOf } from './count.js';

describe('counted', () => {
	it.each([
		[0, 'No people'],
		[1, '1 person'],
		[3, '3 people']
	])('%d', (n, want) => expect(counted(n, 'person', 'people')).toBe(want));
});

describe('someOf', () => {
	it.each([
		[[], ''],
		[['A'], 'A'],
		[['A', 'B'], 'A and B'],
		[['A', 'B', 'C', 'D'], 'A, B and 2 more']
	])('%j', (names, want) => expect(someOf(names)).toBe(want));
});
