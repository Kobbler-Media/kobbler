import { describe, expect, it } from 'vitest';
import { ratingTone } from './rating.js';

describe('ratingTone', () => {
	it.each([
		[8.2, 10, 'high'],
		[7, 10, 'high'],
		[6.1, 10, 'mid'],
		[5.5, 10, 'mid'],
		[4.9, 10, 'low'],
		[4.2, 5, 'high'],
		[3, 5, 'mid'],
		[2.1, 5, 'low']
	] as const)('%s out of %s reads as %s', (rating, scale, tone) => {
		expect(ratingTone(rating, scale)).toBe(tone);
	});
	it('no rating has no tone', () => expect(ratingTone(null, 10)).toBeNull());
});
