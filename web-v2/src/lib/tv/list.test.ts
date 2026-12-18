import { describe, expect, it } from 'vitest';
import type { TvShow } from '#lib/api/types.js';
import {
	apiFilters,
	apiParams,
	appendUnique,
	canJump,
	libraryCount,
	listQuery,
	parseListState,
	showStatusLabel,
	showTile,
	yearSpan,
	type ListState
} from './list.js';

const base: ListState = { filter: 'all', sort: 'title', q: '', genre: '' };

describe('parseListState', () => {
	it.each([
		['', base],
		['filter=wanting&sort=created_at', { ...base, filter: 'wanting', sort: 'created_at' }],
		['filter=bogus&sort=bogus', base],
		['q=%20scrubs%20&genre=Comedy', { ...base, q: 'scrubs', genre: 'Comedy' }],
		['sort=size_desc', { ...base, sort: 'size_desc' }]
	])('%s', (qs, want) => {
		expect(parseListState(new URLSearchParams(qs))).toEqual(want);
	});
});

describe('listQuery', () => {
	it('leaves defaults out and round-trips', () => {
		expect(listQuery(base)).toEqual({
			filter: undefined,
			sort: undefined,
			q: undefined,
			genre: undefined
		});
		const s: ListState = { filter: 'ended', sort: 'next_airing', q: 'x', genre: 'Drama' };
		const qs = new URLSearchParams(
			Object.entries(listQuery(s)).filter(([, v]) => v) as [string, string][]
		);
		expect(parseListState(qs)).toEqual(s);
	});
});

describe('apiFilters', () => {
	it.each([
		['all', {}],
		['wanting', { wanting: true }],
		['returning', { status: 'continuing' }],
		['ended', { status: 'ended' }]
	] as const)('%s', (filter, want) => {
		const got = Object.fromEntries(
			Object.entries(apiFilters({ ...base, filter })).filter(([, v]) => v !== undefined)
		);
		expect(got).toEqual(want);
	});

	it('passes search and genre', () => {
		expect(apiFilters({ ...base, q: 'abc', genre: 'Comedy' })).toMatchObject({
			search: 'abc',
			genre: 'Comedy'
		});
	});
});

describe('apiParams', () => {
	it('pages forward from a cursor', () => {
		expect(apiParams(base, { cursor: 'c1' })).toMatchObject({
			cursor: 'c1',
			direction: 'forward',
			sort: undefined
		});
	});
	it('pages backward', () => {
		expect(apiParams(base, { cursor: 'c0', backward: true })).toMatchObject({
			cursor: 'c0',
			direction: 'backward'
		});
	});
	it('starts a letter window at the target', () => {
		expect(apiParams(base, { around: 'id' })).toMatchObject({ around: 'id', around_before: 0 });
	});
	it('sends non-title sorts', () => {
		expect(apiParams({ ...base, sort: 'created_at' }).sort).toBe('created_at');
	});
});

describe('canJump', () => {
	it.each([
		[base, true],
		[{ ...base, sort: 'created_at' as const }, false],
		[{ ...base, q: 'x' }, false],
		[{ ...base, filter: 'ended' as const }, true]
	])('%o', (s, want) => expect(canJump(s)).toBe(want));
});

describe('showStatusLabel', () => {
	it.each([
		['continuing', 'Returning'],
		['ended', 'Ended'],
		['canceled', 'Canceled'],
		[null, undefined],
		['weird', undefined]
	])('%s', (s, want) => expect(showStatusLabel(s)).toBe(want));
});

describe('libraryCount', () => {
	it.each([
		[0, 10, undefined],
		[10, 10, undefined],
		[12, 10, undefined],
		[3, 10, '3 of 10 episodes'],
		[3, 0, undefined]
	])('%i of %i', (have, aired, want) =>
		expect(libraryCount({ in_library_count: have, aired_episode_count: aired })).toBe(want)
	);
});

describe('yearSpan', () => {
	it.each([
		[
			{ year: 2001, first_aired: '2001-10-02', last_aired: '2010-03-17', status: 'ended' },
			'2001–2010'
		],
		[
			{ year: 2019, first_aired: '2019-01-01', last_aired: '2026-11-01', status: 'continuing' },
			'2019–'
		],
		[{ year: 2020, first_aired: null, last_aired: null, status: null }, '2020'],
		[
			{ year: 2020, first_aired: '2020-01-01', last_aired: '2020-05-01', status: 'canceled' },
			'2020'
		],
		[{ year: null, first_aired: null, last_aired: null, status: 'ended' }, undefined]
	])('%o', (s, want) => expect(yearSpan(s)).toBe(want));
});

describe('showTile', () => {
	it.each([
		[{ in_library_count: 3, auto_want_mode: 'none' }, 'library'],
		[{ in_library_count: 0, auto_want_mode: 'new_only' }, 'wanted'],
		[{ in_library_count: 0, auto_want_mode: 'none' }, undefined]
	])('%o', (s, want) =>
		expect(showTile({ id: 'x', title: 'X', ...s } as TvShow).status).toBe(want)
	);
});

describe('appendUnique', () => {
	it('drops ids already listed', () => {
		expect(
			appendUnique([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }]).map((x) => x.id)
		).toEqual(['a', 'b', 'c']);
	});
});
