import { describe, expect, it } from 'vitest';
import {
	BLANK_RULE,
	episodeMode,
	ruleProblem,
	ruleSummary,
	toggled,
	withEpisodeMode
} from './seriesRule.js';

const ok = { ...BLANK_RULE, title: 'Scrubs', series_id: 'SH1', channel_ids: ['a'] };

describe('ruleProblem', () => {
	it.each([
		['valid', ok, null],
		['no title', { ...ok, title: ' ' }, 'Give the rule a title.'],
		['no series', { ...ok, series_id: '' }, 'A series rule needs the guide series it follows.'],
		['no channels', { ...ok, channel_ids: [] }, 'Pick at least one channel.'],
		[
			'half a window',
			{ ...ok, window_start: '18:00' },
			'Set both ends of the time window, or neither.'
		],
		['full window', { ...ok, window_start: '18:00', window_end: '20:00' }, null]
	])('%s', (_, d, want) => expect(ruleProblem(d)).toBe(want));
});

describe('episode modes', () => {
	it.each([
		['new', { new_only: true, min_season: null }],
		['all', { new_only: false, min_season: null }],
		['season', { new_only: false, min_season: 1 }]
	] as const)('%s round-trips', (mode, fields) => {
		const d = withEpisodeMode(ok, mode);
		expect(d).toMatchObject(fields);
		expect(episodeMode(d)).toBe(mode);
	});
	it('keeps a chosen season', () => {
		expect(withEpisodeMode({ ...ok, min_season: 4 }, 'season').min_season).toBe(4);
	});
});

describe('toggled', () => {
	it('adds and removes', () => {
		expect(toggled([1, 2], 3)).toEqual([1, 2, 3]);
		expect(toggled([1, 2], 1)).toEqual([2]);
	});
});

describe('ruleSummary', () => {
	const names: Record<string, string> = { a: 'ABC', b: 'SBS', c: 'Seven', d: 'Nine' };
	it.each([
		['defaults', ok, 'Any day · New episodes · ABC'],
		[
			'days and window',
			{ ...ok, weekdays: [3, 1], window_start: '18:00:00', window_end: '20:30:00' },
			'Mon, Wed · 18:00 to 20:30 · New episodes · ABC'
		],
		[
			'every day reads as any',
			{ ...ok, weekdays: [0, 1, 2, 3, 4, 5, 6] },
			'Any day · New episodes · ABC'
		],
		[
			'season and many channels',
			{ ...ok, new_only: false, min_season: 3, channel_ids: ['a', 'b', 'c', 'd'] },
			'Any day · Season 3 on · ABC, SBS and 2 more'
		]
	])('%s', (_, d, want) => expect(ruleSummary(d, (id) => names[id])).toBe(want));
});
