import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({ resolve: (id: string) => id }));
const { hubTiles } = await import('./hub.js');
import type { LibraryStats } from '#lib/api/types.js';

const stats = {
	movies_count: 7,
	tv_shows_count: 1,
	books_count: 1200,
	audiobooks_count: 0,
	sports_count: 2,
	shelves_count: 1,
	people_count: 80
} as LibraryStats;

describe('hubTiles', () => {
	const tiles = hubTiles(stats, { movies: '/m.jpg' });
	it.each([
		['movies', '/movies', '7 movies'],
		['tv', '/tv', '1 show'],
		['books', '/books', '1,200 books'],
		['audiobooks', '/audiobooks', '0 audiobooks'],
		['sports', '/sports', '2 leagues'],
		['shelves', '/shelves', '1 shelf'],
		['people', '/people', '80 people']
	])('%s', (key, href, count) => {
		expect(tiles.find((t) => t.key === key)).toMatchObject({ href, count });
	});
	it('carries the art it was given', () => {
		expect(tiles[0].image).toBe('/m.jpg');
		expect(tiles[1].image).toBeUndefined();
	});
});
