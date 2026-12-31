import { describe, expect, it, vi } from 'vitest';
import type { DiscoverTitle } from '#lib/library/discoverDetail.js';

vi.mock('$app/paths', () => ({
	resolve: (id: string, p: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_m, k: string) => p[k])
}));
const { discoverPlay } = await import('./links.js');

const NOW = Date.parse('2026-12-17');
const t = (over: Partial<DiscoverTitle>) =>
	({ releaseDate: null, seasons: [], ...over }) as DiscoverTitle;

describe('discoverPlay', () => {
	it.each([
		[
			'a released movie',
			'movie',
			t({ releaseDate: '2021-10-22' }),
			{ href: '/play/movie/438631?discover=tmdb', label: 'Stream' }
		],
		['an unreleased movie', 'movie', t({ releaseDate: '2027-03-01' }), null],
		[
			"a show's first real season, specials skipped",
			'tv',
			t({ seasons: [{ season_number: 0 }, { season_number: 1, episode_count: 9 }] }),
			{ href: '/play/episode/438631?discover=tmdb&season=1&episode=1', label: 'Stream S1 E1' }
		],
		[
			'a show with only an upcoming season',
			'tv',
			t({ seasons: [{ season_number: 1, air_date: '2027-01-10' }] }),
			null
		],
		['a book', 'book', t({}), null]
	])('%s', (_name, kind, title, want) => {
		expect(discoverPlay(kind, 'tmdb', '438631', title, NOW)).toEqual(want);
	});
});
