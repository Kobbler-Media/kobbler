import { describe, expect, it } from 'vitest';
import type { TvEpisode, TvSeason } from '#lib/api/types.js';
import {
	airLabel,
	episodeCode,
	episodeName,
	episodeProgress,
	isUnaired,
	nextUp,
	pickSeason,
	seasonLabel,
	seasonSubtitle,
	seasonSummary,
	sortedSeasons,
	unwantMessage
} from './episodes.js';

function ep(id: string, n: number, o: Partial<TvEpisode> = {}): TvEpisode {
	return {
		id,
		season_id: 's',
		episode_identifier: String(n),
		episode_sort_order: n,
		title: null,
		description: null,
		still_url: null,
		air_date: null,
		runtime: 30,
		is_in_library: true,
		want_status: 'none',
		created_at: '',
		updated_at: '',
		...o
	};
}

function season(id: string, n: number, episodes: TvEpisode[], o: Partial<TvSeason> = {}): TvSeason {
	return {
		id,
		show_id: 'show',
		season_identifier: String(n),
		season_sort_order: n,
		title: `Season ${n}`,
		description: null,
		poster_url: null,
		air_date: null,
		episode_count: episodes.length,
		is_special: false,
		auto_want_mode: 'inherit',
		created_at: '',
		episodes,
		...o
	};
}

describe('labels', () => {
	it.each([
		[{ is_special: false, season_identifier: '2', title: 'Season 2' }, 'Season 2', undefined],
		[{ is_special: true, season_identifier: '0', title: 'Specials' }, 'Specials', undefined],
		[
			{ is_special: false, season_identifier: '3', title: 'The Final Chapter' },
			'Season 3',
			'The Final Chapter'
		],
		[{ is_special: false, season_identifier: '1', title: null }, 'Season 1', undefined]
	])('%o', (s, label, sub) => {
		expect(seasonLabel(s)).toBe(label);
		expect(seasonSubtitle(s)).toBe(sub);
	});

	it('codes and names', () => {
		expect(
			episodeCode(
				{ is_special: false, season_identifier: '2', title: null },
				{ episode_identifier: '5' }
			)
		).toBe('S2 E5');
		expect(
			episodeCode(
				{ is_special: true, season_identifier: '0', title: null },
				{ episode_identifier: '1' }
			)
		).toBe('Special 1');
		expect(episodeName({ title: '  ', episode_identifier: '4' })).toBe('Episode 4');
		expect(episodeName({ title: 'Pilot', episode_identifier: '1' })).toBe('Pilot');
	});
});

describe('sortedSeasons', () => {
	it('puts specials last', () => {
		const s = sortedSeasons([
			season('b', 2, []),
			season('sp', 0, [], { is_special: true }),
			season('a', 1, [])
		]);
		expect(s.map((x) => x.id)).toEqual(['a', 'b', 'sp']);
	});
});

describe('pickSeason', () => {
	const show = {
		seasons: [
			season('sp', 0, [ep('x', 1)], { is_special: true }),
			season('s1', 1, [ep('a', 1)]),
			season('s2', 2, [ep('b', 1)])
		],
		continue_episode: { season_idx: 1, episode_idx: 0, episode_id: 'b', position_seconds: 0 }
	};
	it.each([
		['s1', 's1'],
		['nope', 's2'],
		[null, 's2']
	])('requested %s', (req, want) => expect(pickSeason(show, req)).toBe(want));
	it('falls back to the first real season', () =>
		expect(pickSeason({ ...show, continue_episode: null })).toBe('s1'));
	it('copes with no seasons', () => expect(pickSeason({ seasons: [] })).toBeUndefined());
});

describe('nextUp', () => {
	const cont = (id: string, pos = 0) => ({
		season_idx: 0,
		episode_idx: 0,
		episode_id: id,
		position_seconds: pos
	});
	const s1 = () =>
		season('s1', 1, [
			ep('a', 1, { watched: true }),
			ep('b', 2),
			ep('c', 3, { is_in_library: false }),
			ep('d', 4)
		]);

	it.each([
		[
			'resumes mid-episode',
			{ seasons: [s1()], continue_episode: cont('b', 600) },
			'b',
			600,
			'Resume S1 E2 · 20m left'
		],
		[
			'plays the continue episode from the top',
			{ seasons: [s1()], continue_episode: cont('b', 10) },
			'b',
			0,
			'Play S1 E2'
		],
		[
			'skips a continue episode not on disk',
			{ seasons: [s1()], continue_episode: cont('c') },
			'd',
			0,
			'Play S1 E4'
		],
		[
			'without a continue episode, first unwatched on disk',
			{ seasons: [s1()], continue_episode: null },
			'b',
			0,
			'Play S1 E2'
		]
	])('%s', (_, show, id, pos, label) => {
		const n = nextUp(show)!;
		expect(n.episode.id).toBe(id);
		expect(n.position).toBe(pos);
		expect(n.label).toBe(label);
	});

	it('rewatches from the first on disk when everything is watched', () => {
		const s = season('s1', 1, [ep('a', 1, { watched: true }), ep('b', 2, { watched: true })]);
		expect(nextUp({ seasons: [s], continue_episode: null })!.episode.id).toBe('a');
	});

	it('is null with nothing on disk', () => {
		expect(
			nextUp({ seasons: [season('s1', 1, [ep('a', 1, { is_in_library: false })])] })
		).toBeNull();
	});

	it('shows progress when resuming', () => {
		expect(nextUp({ seasons: [s1()], continue_episode: cont('b', 900) })!.progress).toBe(50);
	});
});

describe('episodeProgress', () => {
	it.each([
		[{ watched: false, watch_position_seconds: 900, runtime: 30 }, 50],
		[{ watched: true, watch_position_seconds: 900, runtime: 30 }, null],
		[{ watched: false, watch_position_seconds: 30, runtime: 30 }, null],
		[{ watched: false, watch_position_seconds: 900, runtime: null }, null]
	])('%o', (e, want) => expect(episodeProgress(e)).toBe(want));
});

describe('air dates', () => {
	const now = new Date(2026, 11, 17, 15);
	it.each([
		['2026-12-17', false, '17 Dec 2026'],
		['2026-12-18', true, 'Airs 18 Dec'],
		['2027-01-05', true, 'Airs 5 Jan 2027'],
		['2016-03-12', false, '12 Mar 2016']
	])('%s', (d, unaired, label) => {
		expect(isUnaired({ air_date: d }, now)).toBe(unaired);
		expect(airLabel({ air_date: d }, now)).toBe(label);
	});
	it('no date', () => expect(airLabel({ air_date: null }, now)).toBeUndefined());
});

describe('seasonSummary', () => {
	it.each([
		[[ep('a', 1), ep('b', 2)], '2 episodes'],
		[[ep('a', 1), ep('b', 2, { is_in_library: false })], '2 episodes · 1 on disk'],
		[[ep('a', 1, { is_in_library: false })], '1 episode']
	])('%#', (eps, want) => expect(seasonSummary({ episodes: eps })).toBe(want));
});

describe('unwantMessage', () => {
	it.each([
		[{ unwanted_count: 3, auto_want_disabled: false }, 'show', 'Removed 3 episodes from Wanted'],
		[
			{ unwanted_count: 1, auto_want_disabled: true },
			'season',
			'Removed 1 episode from Wanted. Auto-want for this season is now off, so they stay unwanted.'
		],
		[{ unwanted_count: 0, auto_want_disabled: false }, 'show', 'Nothing was wanted']
	] as const)('%o', (r, scope, want) => expect(unwantMessage(r, scope)).toBe(want));
});
