import { describe, expect, it } from 'vitest';
import { facts, longDate } from './facts.js';

describe('facts', () => {
	it('leaves out what has no value', () => {
		const link = { text: 'A', href: '/a' };
		expect(
			facts(['Network', 'HBO'], ['Status', undefined], ['Genres', ''], ['By', []], ['With', [link]])
		).toEqual([
			{ label: 'Network', value: 'HBO' },
			{ label: 'With', value: [link] }
		]);
	});
});

describe('longDate', () => {
	it.each([
		['2016-03-12', '12 March 2016'],
		['2016-03-12T00:00:00Z', '12 March 2016'],
		[null, null]
	])('%s', (iso, want) => expect(longDate(iso)).toBe(want));
});
