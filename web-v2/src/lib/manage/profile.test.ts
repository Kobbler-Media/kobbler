import { describe, expect, it } from 'vitest';
import { pairingProblem, passwordProblem, pinProblem, squareCrop } from './profile.js';

describe('passwordProblem', () => {
	it.each([
		['', 'longenough', 'longenough', 'Enter your current password.'],
		['old', 'short', 'short', 'The new password needs at least 8 characters.'],
		['old', 'longenough', 'different1', "The new passwords don't match."],
		['old', 'longenough', 'longenough', null]
	])('%#', (c, n, f, out) => expect(passwordProblem(c, n, f)).toBe(out));
});

describe('pinProblem', () => {
	it.each([
		['12', '12', 'The PIN needs at least 3 characters.'],
		['12 34', '12 34', "The PIN can't contain spaces."],
		['1234', '1235', "The PINs don't match."],
		[' 1234 ', '1234', null]
	])('%j', (p, c, out) => expect(pinProblem(p, c)).toBe(out));
});

describe('squareCrop', () => {
	it.each([
		[400, 200, { sx: 100, sy: 0, size: 200 }],
		[200, 401, { sx: 0, sy: 100, size: 200 }],
		[256, 256, { sx: 0, sy: 0, size: 256 }]
	])('%i x %i', (w, h, out) => expect(squareCrop(w, h)).toEqual(out));
});

describe('pairingProblem', () => {
	it.each([
		['K7M2', null],
		['K7M', 'The code is 4 to 32 letters and digits.'],
		['K7M2-P9', 'The code is 4 to 32 letters and digits.']
	])('%s', (c, out) => expect(pairingProblem(c)).toBe(out));
});
