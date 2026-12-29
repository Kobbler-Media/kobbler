import { beforeEach, describe, expect, it, vi } from 'vitest';

const page = vi.hoisted(() => (items: unknown[]) => vi.fn(async () => ({ items })));
const api = vi.hoisted(() => ({
	getMovies: vi.fn(),
	getTvShows: vi.fn(),
	getSportsLeagues: vi.fn(),
	getBooks: vi.fn()
}));
vi.mock('#lib/api/movies.js', () => ({ getMovies: api.getMovies }));
vi.mock('#lib/api/tv.js', () => ({ getTvShows: api.getTvShows }));
vi.mock('#lib/api/sports.js', () => ({ getSportsLeagues: api.getSportsLeagues }));
vi.mock('#lib/api/books.js', () => ({ getBooks: api.getBooks }));
const { formatClash, isLibraryTitle, searchLibrary, withoutYear } = await import('./library.js');

const video = { id: 'v', title: 'Home Videos', year: 2009, poster_url: '/p' };
beforeEach(() => {
	vi.clearAllMocks();
	for (const f of [api.getMovies, api.getTvShows, api.getSportsLeagues])
		f.mockImplementation(page([video]));
	api.getBooks.mockImplementation(
		page([
			{
				id: 'b',
				title: 'Family Recipes',
				pubdate: '1998-04-01',
				cover_url: '/c',
				authors: [{ name: 'Ann' }, { name: 'Bo' }],
				formats: ['EPUB']
			}
		])
	);
});

describe('searching the library', () => {
	it.each([
		['movie', api.getMovies],
		['tv', api.getTvShows],
		['sport', api.getSportsLeagues]
	] as const)('%s', async (type, fn) => {
		expect(await searchLibrary(type, 'home')).toEqual([
			{ library_id: 'v', title: 'Home Videos', year: 2009, poster_url: '/p' }
		]);
		expect(fn).toHaveBeenCalledWith({ search: 'home', limit: 30 });
	});

	it.each(['book', 'audiobook'] as const)('%s', async (type) => {
		expect(await searchLibrary(type, 'family')).toEqual([
			{
				library_id: 'b',
				title: 'Family Recipes',
				year: 1998,
				poster_url: '/c',
				byline: 'Ann, Bo',
				formats: ['EPUB']
			}
		]);
	});
});

it.each([
	['Alien 1979', 'Alien'],
	['Alien (1979)', 'Alien'],
	['1917', '1917'],
	['1917 2019', '1917'],
	['Area 51', 'Area 51'],
	['', '']
])('withoutYear(%j)', (q, want) => expect(withoutYear(q)).toBe(want));

it.each([
	['a new format', ['a.epub'], ['PDF'], []],
	['the format it has', ['a.epub'], ['EPUB'], ['EPUB']],
	['two new files of one format', ['a.epub', 'b.EPUB'], [], ['EPUB']],
	['audio, which keeps every file', ['1.mp3', '2.mp3'], ['MP3'], []]
])('formatClash: %s', (_, names, formats, want) =>
	expect(formatClash(names, formats)).toEqual(want)
);

it('tells a library title from a provider match', () => {
	expect(isLibraryTitle({ library_id: 'v', title: 'x', year: null, poster_url: null })).toBe(true);
	expect(isLibraryTitle({ provider: 'tmdb', provider_id: '1', title: 'x' })).toBe(false);
});
