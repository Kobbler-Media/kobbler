import { describe, expect, it } from 'vitest';
import { highlight, namesKinds } from './rows.js';

describe('highlight', () => {
	it.each([
		['Dune: Part Two', 'part', ['Dune: ', 'Part', ' Two']],
		['Dune', 'dune', ['', 'Dune', '']],
		['Dune', 'x', ['Dune', '', '']],
		['Dune', '', ['Dune', '', '']]
	])('%s / %s', (text, q, want) => expect(highlight(text, q)).toEqual(want));
});

describe('namesKinds', () => {
	const rows = (...kinds: string[]) =>
		kinds.map((kind, i) => ({ key: `${i}`, title: '', href: '', kind }));
	it.each([
		['one kind', { key: 's', rows: rows('Movie', 'Movie') }, false],
		['two kinds', { key: 's', rows: rows('TV series', 'Episode') }, true],
		['a mixed list that happens to hold one', { key: 's', rows: rows('Movie'), mixed: true }, true]
	])('%s', (_, s, want) => expect(namesKinds(s)).toBe(want));
});
