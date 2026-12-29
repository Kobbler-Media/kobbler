import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({ resolve: (id: string) => '/v2' + id }));

const { genreLinks } = await import('./genres.js');

describe('genreLinks', () => {
	it.each([
		[['Drama'], [{ text: 'Drama', href: '/v2/movies?genre=Drama' }]],
		[
			['Sci-Fi & Fantasy'],
			[{ text: 'Sci-Fi & Fantasy', href: '/v2/movies?genre=Sci-Fi+%26+Fantasy' }]
		],
		[[], []],
		[null, []],
		[undefined, []]
	])('%j', (names, want) => expect(genreLinks('/movies', names)).toEqual(want));
});
