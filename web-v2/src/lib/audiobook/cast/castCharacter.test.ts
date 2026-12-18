import { describe, expect, it } from 'vitest';
import { bibleText, partLabel, speakerHue } from './castCharacter.js';
import { character } from './fixtures.js';

describe('partLabel', () => {
	it.each([
		['the narrator', character('N', { narrator: true }), 'Narrator'],
		['a generic part', character('crowd', { generic: true }), 'Read by the narrator'],
		['a pooled part', character('guard', { pooled: true }), 'Minor part'],
		['a main part', character('Ann'), null]
	])('%s', (_, c, want) => {
		expect(partLabel(c)).toBe(want);
	});
});

describe('bibleText', () => {
	it.each([
		['a filled field', { age: 'old' }, 'old'],
		['a blank field', { age: '  ' }, null],
		['a non-text field', { age: 40 }, null],
		['a missing field', {}, null]
	])('%s', (_, bible, want) => {
		expect(bibleText(character('Ann', { bible }), 'age')).toBe(want);
	});
});

describe('speakerHue', () => {
	it('is stable per id and within a circle', () => {
		expect(speakerHue('abc')).toBe(speakerHue('abc'));
		expect(speakerHue('some-long-id')).toBeGreaterThanOrEqual(0);
		expect(speakerHue('some-long-id')).toBeLessThan(360);
	});
});
