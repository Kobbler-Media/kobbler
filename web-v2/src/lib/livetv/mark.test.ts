import { describe, expect, it } from 'vitest';
import { channelMark, fitMark } from './mark.js';

describe('channelMark', () => {
	it.each([
		['BBC One', 'BBC One', null],
		['UK: Sky Sports 1 FHD', 'Sky Sports 1', 'FHD'],
		['CA| TNT Sports 3 4K', 'TNT Sports 3', '4K'],
		['DE - History HD', 'History', 'HD'],
		['[US] ESPN', '[US] ESPN', null],
		['US: ESPN (HD)', 'ESPN', 'HD'],
		['Sky News HEVC HD', 'Sky News', 'HEVC'],
		['ITV - Wales', 'ITV - Wales', null],
		['HD', 'HD', null],
		['UK:', 'UK:', null]
	])('%s', (name, text, tag) => expect(channelMark(name)).toMatchObject({ text, tag }));
	it('gives one broadcaster one colour', () =>
		expect(channelMark('Sky News').hue).toBe(channelMark('UK: Sky Sports 1 HD').hue));
});

describe('fitMark', () => {
	it.each([
		['E4', 1],
		['Sky News', 1],
		['National Geographic Wild', 2]
	])('%s in a small tile', (text, atLeast) => {
		const f = fitMark(text, 64, 40);
		expect(f.lines).toBeGreaterThanOrEqual(atLeast);
		expect(f.size).toBeGreaterThanOrEqual(10);
		expect(f.size * f.lines).toBeLessThanOrEqual(40);
	});
	it('never sets type smaller than can be read', () =>
		expect(fitMark('Antidisestablishmentarianism', 40, 24).size).toBe(10));
});
