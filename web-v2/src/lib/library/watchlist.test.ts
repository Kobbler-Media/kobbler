import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));
const { upcomingTiles, watchlistTiles } = await import('./watchlist.js');
import type { UpcomingItem } from '#lib/api/discover.js';
import type { WatchlistEntry } from '#lib/api/tv.js';

const entry = (media_type: 'movie' | 'show', id: string, added_at: string): WatchlistEntry => ({
	media_type,
	media_id: id,
	title: id,
	subtitle: media_type === 'movie' ? '2023' : null,
	image_url: `/img/${id}`,
	link: media_type === 'movie' ? `/movies/${id}` : `/tv/${id}`,
	added_at
});

describe('watchlistTiles', () => {
	it('mixes movies and shows, newest first, and maps v1 links', () => {
		const tiles = watchlistTiles([
			entry('movie', 'a', '2026-12-01'),
			entry('show', 's', '2026-12-02'),
			entry('movie', 'b', '2026-12-03'),
			{ ...entry('show', 'l', '2026-11-01'), link: '/sports/l' }
		]).map((x) => x.tile);
		expect(tiles.map((t) => [t.key, t.href, t.meta])).toEqual([
			['movie:b', '/movies/b', '2023'],
			['show:s', '/tv/s', 'TV show'],
			['movie:a', '/movies/a', '2023'],
			['show:l', '/sports/l', 'Sports league']
		]);
	});
});

describe('upcomingTiles', () => {
	const item = (over: Partial<UpcomingItem>): UpcomingItem => ({
		media_type: 'tv',
		id: 'e1',
		show_id: 's1',
		title: 'Show',
		subtitle: 'S02E05 - Five',
		image_url: null,
		backdrop_url: null,
		logo_url: null,
		date: '2026-12-21',
		link: '/tv/episodes/e1',
		reason: 'watching',
		...over
	});
	it.each([
		[item({}), 'Tomorrow', 'S2 E5 · Five', '/tv/episodes/e1', 'episode'],
		[
			item({
				media_type: 'movie',
				id: 'm1',
				subtitle: '2027',
				date: '2027-03-02',
				link: '/movies/m1'
			}),
			'2 Mar 2027',
			'2027',
			'/movies/m1',
			'movie'
		],
		[
			item({ media_type: 'sport', subtitle: '2026 Monaco GP', link: '/sports/events/e1' }),
			'Tomorrow',
			'2026 Monaco GP',
			'/sports/events/e1',
			'event'
		]
	])('%#', (i, tag, meta, href, kind) => {
		const [{ tile, target }] = upcomingTiles([i], '2026-12-20');
		expect(tile).toMatchObject({ tag, meta, href });
		expect(target).toEqual({ kind: 'up-next', media_type: kind, media_id: i.id });
	});
});
