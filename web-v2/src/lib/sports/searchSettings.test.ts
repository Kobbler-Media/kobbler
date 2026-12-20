import { describe, expect, it } from 'vitest';
import { aliasesText, parseAliases, withSearchSettings } from './searchSettings.js';

describe('search settings', () => {
	it('round-trips aliases', () => {
		const text = 'United States=USA\nGreat Britain=Silverstone';
		const parsed = parseAliases(text);
		expect(parsed).toEqual({ 'United States': 'USA', 'Great Britain': 'Silverstone' });
		expect(aliasesText({ location_aliases: parsed })).toBe(text);
	});
	it.each([
		['', null],
		['junk\n=x\na=', null],
		[' a = b ', { a: 'b' }]
	])('parses %j', (t, want) => expect(parseAliases(t)).toEqual(want));
	it('keeps other metadata keys', () => {
		expect(withSearchSettings({ other: 1, search_title: 'old' }, ' Formula One ', '')).toEqual({
			other: 1,
			search_title: 'Formula One',
			location_aliases: null
		});
		expect(withSearchSettings(null, '', 'a=b')).toEqual({
			search_title: null,
			location_aliases: { a: 'b' }
		});
	});
});
