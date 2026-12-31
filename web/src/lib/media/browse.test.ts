import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({ resolve: (id: string) => id }));
const { browseTiles } = await import('./browse.js');

const filters = {
	genres: ['Comedy', 'War'],
	genre_art: { Comedy: '/art/comedy.jpg' },
	services: [],
	networks: [{ id: 49, name: 'HBO' }],
	studios: [{ id: 41077, name: 'A24' }],
	languages: [],
	certificates: [],
	hides_owned: true
};
const both = new Set(['movies', 'tv']);

describe('browseTiles', () => {
	it.each([
		['all', both, '/discover/popular?genre=Comedy', 1, 1],
		['movie', both, '/discover/popular?filter=movie&genre=Comedy', 0, 1],
		['tv', both, '/discover/popular?filter=tv&genre=Comedy', 1, 0],
		['all', new Set(['tv']), '/discover/popular?genre=Comedy', 1, 0]
	] as const)('%s with %o', (kind, on, genre, networks, studios) => {
		const tiles = browseTiles(filters, on, kind);
		expect(tiles.genres[0].href).toBe(genre);
		expect([tiles.networks.length, tiles.studios.length]).toEqual([networks, studios]);
	});

	it('has a picture for the genres the server sent one for', () =>
		expect(browseTiles(filters, both).genres.map((g) => g.image)).toEqual([
			'/art/comedy.jpg',
			undefined
		]));
});
