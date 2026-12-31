import { describe, expect, it, vi } from 'vitest';
import type { TvEpisode, TvSeason } from '#lib/api/types.js';

vi.mock('$app/paths', () => ({
	resolve: (id: string, p: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_m, k: string) => p[k])
}));
const { discoverEpisode, episodeState, libraryEpisode, seasonShelf } =
	await import('./episodeView.js');
const { TV } = await import('./kind.js');
const { SPORT } = await import('#lib/sports/kind.js');

const now = new Date(2026, 11, 20, 12);
const season = { is_special: false, season_identifier: '2', title: null } as TvSeason;
const ep = (o: Partial<TvEpisode> = {}) =>
	({
		id: 'e1',
		episode_identifier: '5',
		title: 'Pilot',
		description: null,
		still_url: null,
		air_date: '2020-01-01',
		runtime: 30,
		is_in_library: false,
		want_status: 'none',
		file: null,
		...o
	}) as TvEpisode;

describe('episodeState', () => {
	it.each([
		[{ is_in_library: true }, false, 'library', 'In your library'],
		[{ is_in_library: true, want_status: 'wanted' }, false, 'library', 'In your library'],
		[{}, false, 'missing', 'Missing'],
		[{}, true, 'stream', 'Stream'],
		[{ want_status: 'searching' }, true, 'wanted', 'Wanted'],
		[{ want_status: 'search_failed' }, false, 'wanted', 'Wanted'],
		[{ want_status: 'downloading' }, false, 'busy', 'Downloading'],
		[{ want_status: 'ingesting' }, false, 'busy', 'Importing'],
		[{ want_status: 'failed' }, false, 'failed', 'Download failed'],
		[{ air_date: '2027-02-01' }, true, 'upcoming', 'Not aired yet'],
		[{ air_date: '2027-02-01', want_status: 'wanted' }, true, 'upcoming', 'Not aired yet'],
		[{ air_date: '2027-02-01', copy_on_disk: true }, true, 'stream', 'Stream']
	])('%o streaming=%s', (o, streaming, state, label) => {
		expect(episodeState(ep(o), streaming, now)).toEqual({ state, label });
	});
});

describe('libraryEpisode', () => {
	it.each([
		['a file on disk plays', { is_in_library: true }, false, '/play/episode/e1'],
		['no file streams', {}, true, '/play/episode/e1?debrid=1'],
		['no file and no streaming plays nothing', {}, false, null],
		['an upcoming episode plays nothing', { air_date: '2027-01-01' }, true, null]
	])('%s', (_, o, streaming, play) => {
		const v = libraryEpisode(TV, season, ep(o), { streaming, now });
		expect(v.play).toBe(play);
		expect(v.details).toBe('/tv/episodes/e1');
		expect(v).toMatchObject({ ref: 'S2 E5', heading: 'S2 E5 · Pilot' });
		expect(v.meta).toMatch(/^E5 · /);
	});
	it('names the file and only then', () => {
		const file = {
			file_size: 1024 ** 3,
			quality: '1080p',
			release_title: 'R.1080p',
			file_name: 'f'
		};
		const v = libraryEpisode(TV, season, ep({ is_in_library: true, file }), {
			streaming: false,
			now
		});
		expect(v.copy).toBe('1080p · 1.0 GB');
		expect(v.copyTitle).toContain('R.1080p');
		expect(libraryEpisode(TV, season, ep(), { streaming: false, now }).copy).toBeNull();
	});
	it('uses the show art without a still', () => {
		const v = libraryEpisode(TV, season, ep(), { streaming: false, fallbackArt: '/b', now });
		expect(v.art).toBe('/b');
	});
});

describe('libraryEpisode of a league', () => {
	const event = { episode_identifier: 'evt-r3-race', title: 'Monaco GP', air_date: '2026-12-13' };
	it('goes by its name and day, and plays as an event', () => {
		const v = libraryEpisode(SPORT, season, ep({ ...event, is_in_library: true }), {
			streaming: true,
			now
		});
		expect(v).toMatchObject({
			ref: 'Monaco GP',
			heading: 'Monaco GP',
			noun: 'event',
			meta: 'Sun, 13 Dec 2026 · 30m',
			play: '/play/event/e1',
			details: '/sports/events/e1'
		});
	});
	it('has nothing to stream from', () => {
		const v = libraryEpisode(SPORT, season, ep(event), { streaming: true, now });
		expect(v).toMatchObject({ state: 'missing', play: null });
	});
});

describe('discoverEpisode', () => {
	const e = {
		episode_number: 3,
		title: null,
		air_date: '2020-01-01',
		description: 'D',
		still_url: '/s',
		runtime: 45
	};
	it.each([
		['/play/x', false, 'stream'],
		[null, false, 'missing'],
		['/play/x', true, 'wanted']
	])('play %s wanted %s', (play, wanted, state) => {
		const v = discoverEpisode(1, e, { play, wanted, now });
		expect(v).toMatchObject({
			state,
			play,
			wanted,
			details: null,
			ref: 'S1 E3',
			name: 'Episode 3'
		});
	});
});

describe('seasonShelf', () => {
	const have = ep({ is_in_library: true });
	const gone = ep();
	const soon = ep({ air_date: '2027-01-01' });
	it.each([
		[[have, have], 'all', 'All in your library'],
		[[have, have, soon], 'all', 'All in your library'],
		[[have, gone, soon], 'some', '1 of 2 in your library'],
		[[gone, soon], 'none', 'None in your library'],
		[[soon], 'upcoming', 'Not aired yet'],
		[[], 'none', 'None in your library']
	])('%#', (eps, state, text) => {
		expect(seasonShelf(eps, now)).toMatchObject({ state, text });
	});
});
