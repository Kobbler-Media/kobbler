import { expect, it } from 'vitest';
import type { Extra } from './query.js';
import { filterSections, said } from './sections.js';

const x = (label: string, section?: string): Extra => ({ label, section, options: [] });

it('gathers what shares a heading where it first comes up', () => {
	const sections = filterSections([
		['score', x('Score', 'Ratings')],
		['from', x('Released from', 'Release')],
		['votes', x('Votes', 'Ratings')],
		['owned', x('Titles you have')]
	]);
	expect(sections.map((s) => [s.title, s.fields.map(([k]) => k)])).toEqual([
		['Ratings', ['score', 'votes']],
		['Release', ['from']],
		['Titles you have', ['owned']]
	]);
});

const days: Extra = {
	label: 'Released',
	options: [
		{ id: 'any', label: 'Any time' },
		{ id: '30', label: 'Past month' }
	]
};
const service: Extra = {
	label: 'Streaming on',
	kind: 'ids',
	from: [
		{ id: '8', label: 'Netflix' },
		{ id: '9', label: 'Prime' }
	]
};
const about: Extra = { label: 'About', kind: 'ids', hint: '', find: async () => [] };

it.each([
	['nothing', [['days', days]], { days: 'any' }, ''],
	['a choice', [['days', days]], { days: '30' }, 'Past month'],
	['names it has', [['service', service]], { service: '8,9' }, 'Netflix, Prime'],
	['a count of names it has to ask for', [['about', about]], { about: '4,5' }, '2 chosen'],
	[
		'what was typed, by its label',
		[['runtime_min', { label: 'Runs at least', kind: 'number', hint: 'minutes' }]],
		{ runtime_min: '90' },
		'Runs at least 90 minutes'
	],
	[
		'each of several',
		[
			['days', days],
			['service', service]
		],
		{ days: '30', service: '8' },
		'Past month, Netflix'
	]
] as [string, [string, Extra][], Record<string, string>, string][])(
	'a folded section says %s',
	(_, fields, values, want) => expect(said(fields, values)).toBe(want)
);
