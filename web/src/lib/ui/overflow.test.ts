import { describe, expect, it } from 'vitest';
import { howManyFit } from './overflow.js';

describe('howManyFit', () => {
	const row = { lead: 100, buttons: [80, 80, 80], more: 40, hasMore: true, gap: 10 };

	it.each([
		['everything', row, 420, 3],
		['all but the last', row, 419, 2],
		['only the first', row, 240, 1],
		['the lead alone', row, 150, 0],
		['the lead alone in no room at all', row, 0, 0],
		['everything, without a More to make room for', { ...row, hasMore: false }, 370, 3],
		['fewer, once More has to appear', { ...row, hasMore: false }, 369, 2]
	])('%s', (_, r, room, shown) => {
		expect(howManyFit(r, room)).toBe(shown);
	});
});

it('shows no more than it is told to, however much room there is', () => {
	const roomy = { lead: 100, buttons: [80, 80, 80], more: 48, hasMore: true, gap: 10 };
	expect(howManyFit(roomy, 5000, 2)).toBe(2);
	expect(howManyFit(roomy, 200, 2)).toBe(0);
});
