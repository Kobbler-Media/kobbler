import { describe, expect, it } from 'vitest';
import { scopesFor, stepScope, takePrefix } from './scopes.js';

const everyone = scopesFor({ isKids: false, canAsk: true });
const ids = (p: Parameters<typeof scopesFor>[0]) => scopesFor(p).map((s) => s.id);

describe('scopesFor', () => {
	it.each([
		['a grown-up', { isKids: false, canAsk: true }, []],
		['no chat model', { isKids: false, canAsk: false }, ['ask']],
		['kids', { isKids: true, canAsk: true }, ['ask', 'find', 'live']]
	])('%s', (_, who, missing) => {
		const all = everyone.map((s) => s.id);
		expect(ids(who)).toEqual(all.filter((s) => !missing.includes(s)));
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
		expect(takePrefix('?hi', scopesFor({ isKids: true, canAsk: false }))).toBeNull();
	});
});

describe('stepScope', () => {
	it.each([
		['all', 1, 'movies'],
		['all', -1, 'settings'],
		['settings', 1, 'all']
	] as const)('%s %i', (from, by, want) => expect(stepScope(everyone, from, by)).toBe(want));
});
