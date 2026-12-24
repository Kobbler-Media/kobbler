import { describe, expect, it } from 'vitest';
import { DEFAULT_MENU, shownIds } from '#lib/shell/menu.js';
import { scopesFor, stepScope, takePrefix } from './scopes.js';

const all = shownIds(DEFAULT_MENU);
const everyone = scopesFor({ isKids: false, canAsk: true, on: all });
const ids = (p: Parameters<typeof scopesFor>[0]) => scopesFor(p).map((s) => s.id);

describe('scopesFor', () => {
	it.each([
		['a grown-up', { isKids: false, canAsk: true, on: all }, []],
		['no chat model', { isKids: false, canAsk: false, on: all }, ['ask']],
		[
			'kids',
			{ isKids: true, canAsk: true, on: new Set(['movies', 'tv', 'books', 'audiobooks']) },
			['ask', 'find', 'live']
		],
		[
			'only audiobooks',
			{ isKids: false, canAsk: true, on: new Set(['audiobooks']) },
			['movies', 'tv', 'books', 'live']
		],
		[
			'only sport',
			{ isKids: false, canAsk: true, on: new Set(['sports']) },
			['movies', 'books', 'audiobooks', 'find', 'people', 'live']
		]
	])('%s', (_, who, missing) => {
		const every = everyone.map((s) => s.id);
		expect(ids(who)).toEqual(every.filter((s) => !missing.includes(s)));
	});
});

describe('takePrefix', () => {
	it.each([
		['@den', { scope: 'people', q: 'den' }],
		['  @ denis', { scope: 'people', q: 'denis' }],
		['movie: dune', { scope: 'movies', q: 'dune' }],
		['Films:dune', { scope: 'movies', q: 'dune' }],
		['tv:', { scope: 'tv', q: '' }],
		['audio: dune', { scope: 'audiobooks', q: 'dune' }],
		['#tmdb', { scope: 'settings', q: 'tmdb' }],
		['> jobs', { scope: 'settings', q: 'jobs' }],
		['+severance', { scope: 'find', q: 'severance' }],
		['? what next', { scope: 'ask', q: 'what next' }],
		['dune', null],
		['Dune: Part Two', null],
		['movies about sand', null]
	])('%s', (raw, want) => expect(takePrefix(raw, everyone)).toEqual(want));

	it('ignores the prefix of a scope this profile has no chip for', () => {
		expect(takePrefix('?hi', scopesFor({ isKids: true, canAsk: false, on: all }))).toBeNull();
	});
});

describe('stepScope', () => {
	it.each([
		['all', 1, 'movies'],
		['all', -1, 'settings'],
		['settings', 1, 'all']
	] as const)('%s %i', (from, by, want) => expect(stepScope(everyone, from, by)).toBe(want));
});
