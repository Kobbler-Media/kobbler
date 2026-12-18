import { describe, expect, it } from 'vitest';
import { episodeSubtitle } from './meta.js';

describe('episodeSubtitle', () => {
	it.each([
		['1', '2', 'Why Would I Want to Hurt You?', 'S1 · E2 · Why Would I Want to Hurt You?'],
		['01', '02', null, 'S1 · E2'],
		[null, '7', 'Pilot', 'E7 · Pilot']
	])('%s %s %s', (s, e, t, want) => {
		expect(episodeSubtitle(s, e, t)).toBe(want);
	});
});
