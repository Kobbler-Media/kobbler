import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));
const { watchlistRails } = await import('./watchlist.js');
import type { WatchlistEntry } from '#lib/api/tv.js';

const e = (media_type: 'movie' | 'show', id: string, added_at: string): WatchlistEntry => ({
	media_type,
	media_id: id,
	title: id,
	subtitle: media_type === 'movie' ? '2023' : null,
	image_url: `/img/${id}`,
	link: media_type === 'movie' ? `/movies/${id}` : `/tv/${id}`,
	added_at
});

describe('watchlistRails', () => {
	it('splits by type, newest first, and maps v1 links', () => {
		const rails = watchlistRails([
			e('movie', 'a', '2026-12-01'),
			e('show', 's', '2026-12-02'),
			e('movie', 'b', '2026-12-03')
		]);
		expect(rails.map((r) => r.title)).toEqual(['Movies', 'TV shows']);
		expect(rails[0].items.map((i) => i.tile.key)).toEqual(['movie:b', 'movie:a']);
		expect(rails[0].items[0].tile).toMatchObject({
			href: '/movies/b',
			poster: '/img/b',
			meta: '2023'
		});
		expect(rails[1].items[0].tile.href).toBe('/tv/s');
	});
	it('leaves out empty types', () => {
		expect(watchlistRails([e('show', 's', '2026-12-02')]).map((r) => r.type)).toEqual(['show']);
		expect(watchlistRails([])).toEqual([]);
	});
});
