import { describe, expect, it } from 'vitest';
import type { TvSeason, TvShow } from '#lib/api/types.js';
import {
	episodeCreate,
	episodeForm,
	seasonCreate,
	seasonForm,
	showForm,
	showPatch
} from './forms.js';

describe('show edit', () => {
	const show = {
		title: 'Scrubs',
		sort_title: null,
		original_title: null,
		year: 2001,
		status: 'ended',
		network: 'NBC',
		content_rating: null,
		genres: ['Comedy'],
		first_aired: '2001-10-02',
		runtime: 22,
		description: null,
		alternate_titles: null
	} as unknown as TvShow;
	it('round-trips and leaves blanks out', () => {
		expect(showPatch(showForm(show))).toEqual({
			title: 'Scrubs',
			year: 2001,
			status: 'ended',
			network: 'NBC',
			genres: ['Comedy'],
			first_aired: '2001-10-02',
			runtime: 22,
			alternate_titles: []
		});
	});
	it('opens a show with no genres on file', () => {
		expect(showForm({ ...show, genres: null })).toMatchObject({ genres: '' });
	});
	it('sends edited values', () => {
		expect(
			showPatch({
				...showForm(show),
				title: ' Scrubs (US) ',
				year: '2002',
				genres: 'Comedy, Drama',
				alternate_titles: ['Scrubs, US']
			})
		).toMatchObject({
			title: 'Scrubs (US)',
			year: 2002,
			genres: ['Comedy', 'Drama'],
			alternate_titles: ['Scrubs, US']
		});
	});
});

describe('season create', () => {
	const seasons = [
		{ season_sort_order: 1, is_special: false },
		{ season_sort_order: 2, is_special: false },
		{ season_sort_order: 0, is_special: true }
	] as TvSeason[];
	it('proposes the next number', () => {
		expect(seasonForm(undefined, seasons)).toMatchObject({
			season_identifier: '3',
			season_sort_order: '3'
		});
	});
	it.each([
		[
			{ season_identifier: '3', season_sort_order: '3' },
			{ season_identifier: '3', season_sort_order: 3, is_special: false }
		],
		[
			{ season_identifier: '4', season_sort_order: '' },
			{ season_identifier: '4', season_sort_order: 4, is_special: false }
		],
		[{ season_identifier: '', season_sort_order: '1' }, null],
		[{ season_identifier: 'Extras', season_sort_order: '' }, null]
	])('%o', (patch, want) => {
		expect(seasonCreate({ ...seasonForm(undefined, []), ...patch })).toEqual(want);
	});
});

describe('episode create', () => {
	it('numbers after the last episode and keeps the title', () => {
		const f = { ...episodeForm(undefined, [{ episode_sort_order: 7 }] as never), title: 'Bonus' };
		expect(episodeCreate(f)).toEqual({
			episode_identifier: '8',
			episode_sort_order: 8,
			title: 'Bonus'
		});
	});
});
