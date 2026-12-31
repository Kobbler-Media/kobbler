import { expect, it } from 'vitest';
import type { Extra } from './query.js';
import { filterSections } from './sections.js';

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
