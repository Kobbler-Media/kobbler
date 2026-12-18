import { describe, expect, it } from 'vitest';
import { groupCounts, groupOf, initials, rangeBetween, roster, voiceLabel } from './castRoster.js';
import { character, voice } from './fixtures.js';

const eli = character('Elizabeth Bennet', {
	line_count: 402,
	aliases: ['Eliza'],
	first_chapter: 1
});
const lydia = character('Lydia Bennet', { line_count: 12, first_chapter: 1 });
const reynolds = character('Mrs. Reynolds', { line_count: 3, pooled: true, first_chapter: 42 });
const footman = character('A footman', {
	line_count: 1,
	generic: true,
	voices: [],
	first_chapter: 28
});
const narrator = character('Narrator', { narrator: true });
const all = [footman, reynolds, narrator, lydia, eli];

describe('groupOf', () => {
	it.each([
		[eli, 'main'],
		[lydia, 'recurring'],
		[reynolds, 'minor'],
		[footman, 'walkon'],
		[narrator, null]
	])('%s', (c, want) => {
		expect(groupOf(c)).toBe(want);
	});
});

describe('roster', () => {
	it('groups the cast biggest part first and leaves the narrator out', () => {
		expect(
			roster(all, '', 'lines', 'all').map((g) => [g.id, g.characters.map((c) => c.name)])
		).toEqual([
			['main', ['Elizabeth Bennet']],
			['recurring', ['Lydia Bennet']],
			['minor', ['Mrs. Reynolds']],
			['walkon', ['A footman']]
		]);
	});
	it('finds by alias and keeps only the chosen group', () => {
		expect(
			roster(all, 'eliza', 'lines', 'all').flatMap((g) => g.characters.map((c) => c.name))
		).toEqual(['Elizabeth Bennet']);
		expect(roster(all, '', 'lines', 'minor').map((g) => g.id)).toEqual(['minor']);
	});
	it.each([
		['name', ['Elizabeth Bennet', 'Lydia Bennet']],
		['first', ['Elizabeth Bennet', 'Lydia Bennet']]
	] as const)('sorts by %s', (sort, want) => {
		const two = [lydia, eli];
		expect(roster(two, '', sort, 'all').flatMap((g) => g.characters.map((c) => c.name))).toEqual(
			want
		);
	});
});

describe('groupCounts', () => {
	it('counts everyone but the narrator', () => {
		expect(groupCounts(all)).toEqual({ all: 4, main: 1, recurring: 1, minor: 1, walkon: 1 });
	});
});

describe('initials', () => {
	it.each([
		['Elizabeth Bennet', 'EB'],
		['Mrs. Reynolds', 'R'],
		['The gardener at Pemberley', 'GP'],
		['Lady Catherine de Bourgh', 'CB'],
		['Mr.', 'M']
	])('%s', (name, want) => {
		expect(initials(name)).toBe(want);
	});
});

describe('voiceLabel', () => {
	it.each([
		[character('Ann', { voices: [voice({ preset_name: 'Ember' })] }), 'Own voice: Ember'],
		[character('Ann', { voices: [voice({ preset_name: 'Ann' })] }), 'Own voice'],
		[character('Ann', { voices: [] }), 'Own voice'],
		[reynolds, 'Background voices'],
		[footman, 'Narrator reads them']
	])('%#', (c, want) => {
		expect(voiceLabel(c)).toBe(want);
	});
});

describe('rangeBetween', () => {
	const order = ['a', 'b', 'c', 'd'];
	it.each([
		['b', 'd', ['b', 'c', 'd']],
		['d', 'b', ['b', 'c', 'd']],
		['x', 'c', ['c']]
	])('%s to %s', (a, b, want) => {
		expect(rangeBetween(order, a, b)).toEqual(want);
	});
});
