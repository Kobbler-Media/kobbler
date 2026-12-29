import { describe, expect, it, vi } from 'vitest';
import type { TvEpisode, TvSeason } from '#lib/api/types.js';

vi.mock('$app/paths', () => ({
	resolve: (id: string, p: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_m, k: string) => p[k])
}));
const { eventDate, eventGroups, eventName, neighbours, nextDate, nextUp, pickSeason, seasonName } =
	await import('./events.js');

const now = new Date(2026, 11, 20, 12);
const here = { is_in_library: true };
const seen = { is_in_library: true, watched: true };

const ev = (id: string, air_date: string | null, o: Partial<TvEpisode> = {}) =>
	({
		id,
		title: id.toUpperCase(),
		episode_identifier: `evt-${id}`,
		episode_sort_order: 1,
		air_date,
		runtime: 100,
		is_in_library: false,
		want_status: 'none',
		...o
	}) as TvEpisode;
const season = (year: number, episodes: TvEpisode[]) =>
	({
		id: `s${year}`,
		season_identifier: String(year),
		season_sort_order: year,
		title: String(year),
		episodes
	}) as TvSeason;
const cont = (id: string, position = 0) => ({
	season_idx: 0,
	episode_idx: 0,
	episode_id: id,
	position_seconds: position
});

it('names events and seasons, with something to go by when they have no title', () => {
	expect(eventName({ title: 'Monaco GP', episode_sort_order: 7 })).toBe('Monaco GP');
	expect(eventName({ title: ' ', episode_sort_order: 7 })).toBe('Event 7');
	expect(seasonName({ title: '2025-2026', season_identifier: '2025-2026' })).toBe('2025-2026');
	expect(seasonName({ title: null, season_identifier: '2026' })).toBe('Season 2026');
});

it.each([
	['2026-12-13', 'Sun, 13 Dec 2026'],
	['2026-12-21', 'Airs Mon 21 Dec'],
	[null, 'No date yet']
])('dates %s', (air_date, want) => expect(eventDate({ air_date }, now)).toBe(want));

describe('eventGroups', () => {
	const ids = (eps: TvEpisode[]) =>
		eventGroups({ episodes: eps }, now).map((g) => [
			'label' in g ? g.label : undefined,
			g.episodes.map((e) => e.id)
		]);
	it('lists what has been on latest first, then what is coming soonest first', () => {
		expect(
			ids([
				ev('later', '2027-01-20'),
				ev('old', '2026-12-01'),
				ev('undated', null),
				ev('soon', '2026-12-27'),
				ev('quali', '2026-12-19', { episode_sort_order: 1 }),
				ev('race', '2026-12-19', { episode_sort_order: 2 })
			])
		).toEqual([
			[undefined, ['race', 'quali', 'old', 'undated']],
			['Coming up', ['soon', 'later']]
		]);
	});
	it('counts an early copy as here', () =>
		expect(ids([ev('early', '2026-12-27', here)])).toEqual([[undefined, ['early']]]));
	it('is empty without events', () => expect(ids([])).toEqual([]));
});

describe('nextUp', () => {
	const old = season(2025, [ev('a', '2025-03-01', here)]);
	it.each([
		[
			'the latest unwatched, not the oldest',
			[ev('b', '2026-12-06', here), ev('c', '2026-12-13', here)],
			'c'
		],
		[
			'past the ones already watched',
			[ev('b', '2026-12-06', here), ev('c', '2026-12-13', seen)],
			'b'
		],
		['only what is here', [ev('b', '2026-12-06', here), ev('c', '2026-12-13')], 'b']
	])('offers %s', (_, episodes, want) => {
		const n = nextUp({ seasons: [old, season(2026, episodes)] });
		expect(n?.episode.id).toBe(want);
		expect(n?.label).toBe(`Play ${want.toUpperCase()}`);
		expect(n?.href).toBe(`/play/event/${want}?from=0`);
	});
	it('resumes the one under way', () => {
		const s = season(2026, [ev('b', '2026-12-06', here), ev('c', '2026-12-13', here)]);
		const n = nextUp({ seasons: [s], continue_episode: cont('b', 1800) });
		expect(n).toMatchObject({
			position: 1800,
			label: 'Resume B · 1h 10m left',
			href: '/play/event/b'
		});
	});
	it('never starts a finished season over', () =>
		expect(nextUp({ seasons: [season(2026, [ev('a', '2026-03-01', seen)])] })).toBeNull());
});

describe('pickSeason', () => {
	const last = season(2025, [ev('a', '2025-03-01', seen)]);
	const running = season(2026, [ev('b', '2026-12-06')]);
	const next = season(2027, [ev('c', '2027-03-01')]);
	it.each([
		['the one asked for', { seasons: [last, running] }, '2025', 's2025'],
		['one asked for by id', { seasons: [last, running] }, 's2025', 's2025'],
		['the one under way, not one yet to start', { seasons: [last, running, next] }, null, 's2026'],
		[
			'the one with something to watch',
			{ seasons: [season(2025, [ev('a', '2025-03-01', here)]), running] },
			null,
			's2025'
		],
		['the server’s pick', { seasons: [last, running], continue_episode: cont('a') }, null, 's2025'],
		['the newest without dates', { seasons: [season(2024, []), next] }, 'gone', 's2027'],
		['nothing', { seasons: [] }, null, undefined]
	])('opens %s', (_, show, asked, want) => expect(pickSeason(show, asked, now)).toBe(want));
});

it('has neighbours by date, across seasons', () => {
	const seasons = [
		season(2026, [ev('c', '2026-05-01'), ev('b', '2026-03-01')]),
		season(2025, [ev('a', '2025-03-01')])
	];
	const n = neighbours({ seasons }, 'b');
	expect([n.previous?.episode.id, n.next?.episode.id]).toEqual(['a', 'c']);
});

it('knows the next date', () => {
	const seasons = [
		season(2026, [ev('a', '2027-01-20'), ev('b', '2026-12-27'), ev('c', '2026-01-01')])
	];
	expect(nextDate({ seasons }, now)).toBe('2026-12-27');
	expect(nextDate({ seasons: [] }, now)).toBeNull();
});
