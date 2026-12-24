import { describe, expect, it } from 'vitest';
import { refit, UNMEASURED } from './fit.js';

describe('refit', () => {
	it('keeps its words while they fit', () => {
		expect(refit(UNMEASURED, 900, 900)).toEqual({ words: true, need: 900 });
	});
	it('turns the whole row to icons when they do not', () => {
		expect(refit(UNMEASURED, 700, 900)).toEqual({ words: false, need: 900 });
	});
	it('does not take the narrow row of icons for a row that fits', () => {
		const icons = refit(UNMEASURED, 700, 900);
		expect(refit(icons, 700, 400)).toBe(icons);
		expect(refit(icons, 899, 400).words).toBe(false);
	});
	it('brings the words back once there is room again', () => {
		const icons = refit(UNMEASURED, 700, 900);
		expect(refit(icons, 900, 400)).toEqual({ words: true, need: 900 });
	});
});
