import { describe, expect, it } from 'vitest';
import { readState } from '#lib/library/list/query.js';
import type { TvShow } from '#lib/api/types.js';
import { SPORT } from '#lib/sports/kind.js';
import { leagues } from '#lib/sports/leagues.js';
import {
	libraryCount,
	showParams,
	shows,
	showStatus,
	showStatusLabel,
	showTile,
	yearSpan
} from './list.js';

const set = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

describe('showParams', () => {
	it.each([
		['', {}],
		['filter=library', { is_in_library: true }],
		['filter=wanted', { wanted: true }],
		['filter=returning&genre=Drama', { status: 'continuing', genre: 'Drama' }],
		['filter=ended&q=abc', { status: 'ended', search: 'abc' }],
		['sort=next_airing', { sort: 'next_airing' }],
		['sort=rating_desc,year_desc', { sort: 'rating_desc,year_desc' }]
	])('%s', (qs, want) =>
		expect(
			set(showParams(readState(new URLSearchParams(qs), shows.spec), { limit: 100, offset: 5 }))
		).toEqual({ limit: 100, ...want })
	);
});

describe('showStatus', () => {
	it.each([
		[
			'episodes on disk',
			{ in_library_count: 3, auto_want_mode: 'none', streamed_at: null },
			'library'
		],
		['wanted', { in_library_count: 0, auto_want_mode: 'new_only', streamed_at: null }, 'wanted'],
		[
			'streamed',
			{ in_library_count: 0, auto_want_mode: 'none', streamed_at: '2026-01-01' },
			undefined
		],
		[
			'streamed and wanted',
			{ in_library_count: 0, auto_want_mode: 'all', streamed_at: '2026-01-01' },
			undefined
		],
		['neither', { in_library_count: 0, auto_want_mode: 'none', streamed_at: null }, undefined]
	] as const)('%s', (_, s, want) => expect(showStatus(s)).toBe(want));
});

describe('showTile', () => {
	const show = {
		id: 'x',
		title: 'X',
		year: 2001,
		status: 'ended',
		size_bytes: 1024 ** 4
	} as TvShow;
	it('says the year and status, or what the list is ordered by', () => {
		expect(showTile(show).meta).toBe('2001 · Ended');
		expect(showTile(show, 'size_desc').meta).toBe('1.0 TB');
	});
});

describe('leagues', () => {
	it.each([
		['filter=wanted', { wanted: true }],
		['filter=library', { is_in_library: true }],
		['filter=returning&sort=next_airing', { status: 'continuing', sort: 'next_airing' }],
		['filter=ended&sort=size_desc', { status: 'ended', sort: 'size_desc' }]
	])('%s', (qs, want) =>
		expect(
			set(showParams(readState(new URLSearchParams(qs), leagues.spec), { limit: 100, offset: 0 }))
		).toEqual({ limit: 100, ...want })
	);
	it('counts events and links to the league', () => {
		const league = {
			id: 'l',
			title: 'F1',
			year: 1950,
			status: 'continuing',
			in_library_count: 3,
			aired_episode_count: 10
		} as TvShow;
		expect(showTile(league, 'title', SPORT)).toMatchObject({
			meta: '1950 · 3 of 10 events',
			status: 'library'
		});
		expect(showTile({ ...league, in_library_count: 0 }, 'title', SPORT).meta).toBe(
			'1950 · Running'
		);
	});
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
