import { describe, expect, it } from 'vitest';
import {
	byAirDate,
	nextToPlay,
	sortedEvents,
	aliasesText,
	anyWanted,
	eventLabel,
	leagueTile,
	parseAliases,
	seasonLabel,
	seasonTile,
	unwantMessage,
	withSearchSettings
} from './sports.js';

describe('labels', () => {
	it.each([
		[{ title: '2026', season_sort_order: 2026 }, '2026'],
		[{ title: ' ', season_sort_order: 3 }, 'Season 3'],
		[{ title: null, season_sort_order: 1 }, 'Season 1']
	])('season %j', (s, want) => expect(seasonLabel(s)).toBe(want));
	it.each([
		[{ title: 'Monaco GP', episode_sort_order: 7 }, 'Monaco GP'],
		[{ title: null, episode_sort_order: 7 }, 'Event 7']
	])('event %j', (e, want) => expect(eventLabel(e)).toBe(want));
});

describe('tiles', () => {
	const league = {
		id: 'l',
		title: 'F1',
		poster_url: '/p',
		backdrop_url: null,
		logo_url: null,
		network: 'Motorsport',
		event_count: 476,
		in_library_event_count: 0,
		wanted_event_count: 2
	} as never;
	it('maps a league', () => {
		expect(leagueTile(league, '/sports/l')).toMatchObject({
			title: 'F1',
			poster: '/p',
			meta: 'Motorsport · 476 events',
			status: 'wanted'
		});
	});
	it('maps a season, falling back to the league poster', () => {
		const s = {
			id: 's',
			title: '2026',
			season_sort_order: 2026,
			poster_url: null,
			actual_episode_count: 121,
			in_library_event_count: 3
		} as never;
		expect(seasonTile(s, league, '/x')).toMatchObject({
			title: '2026',
			poster: '/p',
			meta: '3 of 121 events',
			status: 'library'
		});
	});
	it('names an empty season', () => {
		expect(
			seasonTile(
				{ id: 's', title: null, season_sort_order: 1, poster_url: null } as never,
				league,
				'/x'
			).meta
		).toBe('No events yet');
	});
});

describe('anyWanted', () => {
	it.each([
		[[{ is_in_library: false, want_status: 'wanted' }], true],
		[[{ is_in_library: false, want_status: 'downloading' }], true],
		[[{ is_in_library: true, want_status: 'wanted' }], false],
		[[{ is_in_library: false, want_status: 'none' }], false]
	])('%j', (evs, want) => expect(anyWanted(evs)).toBe(want));
});

describe('unwantMessage', () => {
	it.each([
		[{ unwanted_count: 3, auto_want_disabled: false }, 'Removed 3 events from Wanted'],
		[
			{ unwanted_count: 1, auto_want_disabled: true },
			'Removed 1 event from Wanted. Automatic wanting is off for this league so they stay removed.'
		],
		[{ unwanted_count: 0, auto_want_disabled: false }, 'Nothing in this league was wanted']
	])('%j', (r, want) => expect(unwantMessage(r, 'league')).toBe(want));
});

describe('search settings', () => {
	it('round-trips aliases', () => {
		const text = 'United States=USA\nGreat Britain=Silverstone';
		const parsed = parseAliases(text);
		expect(parsed).toEqual({ 'United States': 'USA', 'Great Britain': 'Silverstone' });
		expect(aliasesText({ location_aliases: parsed })).toBe(text);
	});
	it.each([
		['', null],
		['junk\n=x\na=', null],
		[' a = b ', { a: 'b' }]
	])('parses %j', (t, want) => expect(parseAliases(t)).toEqual(want));
	it('keeps other metadata keys', () => {
		expect(withSearchSettings({ other: 1, search_title: 'old' }, ' Formula One ', '')).toEqual({
			other: 1,
			search_title: 'Formula One',
			location_aliases: null
		});
		expect(withSearchSettings(null, '', 'a=b')).toEqual({
			search_title: null,
			location_aliases: { a: 'b' }
		});
	});
});

describe('events', () => {
	const ev = (id: string, order: number, over: Record<string, unknown> = {}) => ({
		id,
		episode_sort_order: order,
		air_date: '2025-03-14',
		is_in_library: false,
		watched: false,
		...over
	});
	it('sorts by order', () => {
		expect(sortedEvents([ev('b', 2), ev('a', 1)]).map((e) => e.id)).toEqual(['a', 'b']);
	});
	it.each([
		[
			'first unwatched in library',
			[
				ev('a', 1, { is_in_library: true, watched: true }),
				ev('b', 2, { is_in_library: true }),
				ev('c', 3)
			],
			'b'
		],
		[
			'all watched replays the first',
			[
				ev('a', 1, { is_in_library: true, watched: true }),
				ev('b', 2, { is_in_library: true, watched: true })
			],
			'a'
		],
		['nothing in library', [ev('a', 1)], undefined]
	])('nextToPlay: %s', (_, evs, want) => expect(nextToPlay(evs)?.id).toBe(want));
	it('groups by air date, undated last', () => {
		const g = byAirDate([
			ev('x', 9, { air_date: null }),
			ev('b', 2, { air_date: '2025-03-16' }),
			ev('a', 1)
		]);
		expect(g.map((d) => d.items.map((e) => e.id))).toEqual([['a'], ['b'], ['x']]);
		expect(g[0].label).toBe('Fri, 14 Mar 2025');
		expect(g[2].label).toBe('Date to be announced');
	});
});
