import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));
const f = await import('./filmography.js');
import type { PersonFilmographyCredit } from '#lib/api/types.js';

const c = (over: Partial<PersonFilmographyCredit>): PersonFilmographyCredit => ({
	provider_id: '1',
	media_type: 'movie',
	title: 'A',
	credit_type: 'cast',
	in_library: false,
	dismissed: false,
	...over
});

const credits = [
	c({
		provider_id: '1',
		title: 'Owned',
		year: 2020,
		in_library: true,
		library_id: 'm1',
		character: 'Hero'
	}),
	c({
		provider_id: '1',
		title: 'Owned',
		year: 2020,
		in_library: false,
		credit_type: 'crew',
		job: 'Director'
	}),
	c({ provider_id: '2', title: 'Wanted', year: 2024, library_id: 'm2', want_status: 'wanted' }),
	c({ provider_id: '3', title: 'Missing', year: 2010 }),
	c({ provider_id: '4', title: 'Hidden', dismissed: true }),
	c({
		provider_id: '5',
		title: 'Show',
		media_type: 'tv',
		credit_type: 'crew',
		job: 'Writer',
		year: 2015
	})
];

describe('groupCredits', () => {
	it('merges roles for the same title and keeps library state from any row', () => {
		const g = f.groupCredits(credits);
		expect(g).toHaveLength(5);
		expect(g[0]).toMatchObject({ in_library: true, library_id: 'm1', roles: ['Hero', 'Director'] });
		expect([...g[0].types]).toEqual(['cast', 'crew']);
	});
});

describe('splitCredits', () => {
	const g = f.groupCredits(credits);
	it.each([
		[{ type: 'all', media: 'all' }, ['Owned'], ['Wanted', 'Show', 'Missing'], ['Hidden']],
		[{ type: 'crew', media: 'all' }, ['Owned'], ['Show'], []],
		[{ type: 'all', media: 'tv' }, [], ['Show'], []]
	] as const)('%o', (filter, lib, missing, hidden) => {
		const s = f.splitCredits(g, filter);
		expect(s.inLibrary.map((x) => x.title)).toEqual(lib);
		expect(s.missing.map((x) => x.title)).toEqual(missing);
		expect(s.hidden.map((x) => x.title)).toEqual(hidden);
	});
	it.each(['pending', 'skipped', 'imported'])('%s is not wanted', (want_status) => {
		const [g] = f.groupCredits([c({ want_status })]);
		expect(f.creditTile(g).status).toBeUndefined();
		expect(f.wantable([g])).toHaveLength(1);
	});
	it('only offers unwanted, unhidden cast credits for want-all', () => {
		expect(f.wantable(g).map((x) => x.title)).toEqual(['Missing']);
	});
});

describe('creditTile', () => {
	const g = f.groupCredits(credits);
	it.each([
		['Owned', '/movies/m1', 'library'],
		['Wanted', '/movies/m2', 'wanted'],
		['Missing', '/discover/movie/tmdb/3', undefined],
		['Show', '/discover/tv/tmdb/5', undefined]
	])('%s', (title, href, status) => {
		const t = f.creditTile(g.find((x) => x.title === title)!);
		expect(t.href).toBe(href);
		expect(t.status).toBe(status);
	});
});

describe('local updates', () => {
	it('marks every row of a title', () => {
		const k = f.creditKey(credits[0]);
		expect(
			f
				.markWanted(credits, k)
				.filter((x) => x.provider_id === '1')
				.every((x) => x.want_status === 'wanted')
		).toBe(true);
		expect(f.markDismissed(credits, k, true)[1].dismissed).toBe(true);
	});
});

describe('lifeDates', () => {
	it.each([
		['1950-03-02', undefined, 'Born 2 March 1950'],
		['1950-03-02', '2020-01-05', '2 March 1950 to 5 January 2020'],
		[undefined, undefined, null]
	])('%s %s', (b, d, want) => expect(f.lifeDates(b, d)).toBe(want));
});
