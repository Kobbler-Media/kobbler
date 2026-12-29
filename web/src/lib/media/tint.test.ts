import { describe, expect, it } from 'vitest';
import { mixToBase } from './tint.js';

describe('mixToBase', () => {
	it('keeps the base for black-ish art', () => {
		expect(mixToBase(36, 33, 27)).toBe('rgb(36 33 27)');
	});
	it('pulls bright colours most of the way to the base', () => {
		expect(mixToBase(255, 255, 255)).toBe('rgb(135 133 130)');
	});
});
