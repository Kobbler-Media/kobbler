import { describe, expect, it } from 'vitest';
import {
	leagueListParams,
	leagueUrlParams,
	letterJumpAvailable,
	readLeagueQuery
} from './leagueList.js';

const read = (s: string) => readLeagueQuery(new URLSearchParams(s));

describe('readLeagueQuery', () => {
	it.each([
		['', { q: '', wanting: false, sort: 'title', limit: 60, from: '' }],
		[
			'q=%20nba%20&show=wanting&sort=recent&n=120',
			{ q: 'nba', wanting: true, sort: 'created_at', limit: 120, from: '' }
		],
		['n=9999&from=abc', { q: '', wanting: false, sort: 'title', limit: 200, from: 'abc' }],
		['n=-4', { limit: 60 }]
	])('%s', (s, want) => expect(read(s)).toMatchObject(want));
});

describe('letterJumpAvailable', () => {
	it.each([
		['', true],
		['q=f1', false],
		['show=wanting', false],
		['sort=recent', false]
	])('%s', (s, want) => expect(letterJumpAvailable(read(s))).toBe(want));
});

describe('leagueListParams', () => {
	it('starts the page at the jumped-to league', () => {
		expect(leagueListParams(read('from=l1&n=120'))).toEqual({
			search: undefined,
			wanting: undefined,
			sort: 'title',
			limit: 120,
			around: 'l1',
			around_before: 0
		});
	});
	it('ignores a stale jump once the list is filtered or re-sorted', () => {
		expect(leagueListParams(read('from=l1&q=nba'))).toEqual({
			search: 'nba',
			wanting: undefined,
			sort: 'title',
			limit: 60
		});
		expect(leagueListParams(read('from=l1&sort=recent'))).toEqual({
			search: undefined,
			wanting: undefined,
			sort: 'created_at',
			limit: 60
		});
	});
});

describe('leagueUrlParams', () => {
	it('keeps the current view and applies a patch', () => {
		expect(leagueUrlParams(read('q=nba&show=wanting&n=120'), { n: undefined })).toEqual({
			q: 'nba',
			show: 'wanting',
			sort: undefined,
			from: undefined,
			n: undefined
		});
	});
	it('keeps a jump while paging', () => {
		expect(leagueUrlParams(read('from=l1'), { n: 120 })).toEqual({
			q: undefined,
			show: undefined,
			sort: undefined,
			from: 'l1',
			n: 120
		});
	});
});
