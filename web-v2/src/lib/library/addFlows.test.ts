import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));
const api = vi.hoisted(() => ({
	createMovie: vi.fn(),
	createTvShow: vi.fn(),
	createBook: vi.fn(),
	searchMovies: vi.fn(),
	searchTvShows: vi.fn(),
	searchBooks: vi.fn()
}));
vi.mock('#lib/api/index.js', () => api);

const { addCandidate, candidateLibraryHref, candidateYear, searchProviders, moviePayload } =
	await import('./addFlows.js');
import type { MovieSearchResult, TvSearchResult } from '#lib/api/types.js';
import type { MetadataResult } from '#lib/api/index.js';

const movie = {
	provider: 'tmdb',
	external_id: '1',
	title: 'Dune',
	year: 2021,
	poster_url: '/p',
	backdrop_url: null,
	description: 'd',
	rating: 8,
	rating_count: 3,
	genres: ['SF'],
	identifiers: { tmdb_id: '1', imdb_id: null }
} as MovieSearchResult;
const show = {
	...movie,
	network: 'HBO',
	status: 'Ended',
	library_id: 's1'
} as unknown as TvSearchResult;
const book = {
	provider: 'hardcover',
	external_id: 'b',
	title: 'Dune',
	authors: ['Frank Herbert'],
	publish_date: '1965-08-01',
	cover_url: null,
	description: null,
	series: 'Dune',
	series_index: 1,
	rating: 4.2,
	rating_count: 9,
	identifiers: { isbn: '9' }
} as unknown as MetadataResult;

beforeEach(() => vi.clearAllMocks());

describe('payloads and links', () => {
	it('drops empty identifiers', () =>
		expect(moviePayload(movie).identifiers).toEqual({ tmdb_id: '1' }));
	it.each([
		[{ kind: 'movie', r: { ...movie, library_id: 'm1' } }, '/movies/m1'],
		[{ kind: 'tv', r: show }, '/tv/s1'],
		[{ kind: 'movie', r: movie }, null],
		[{ kind: 'book', r: book }, null]
	] as const)('library href %#', (c, want) => expect(candidateLibraryHref(c)).toBe(want));
	it('reads the year from a book publish date', () =>
		expect(candidateYear({ kind: 'book', r: book })).toBe(1965));
});

describe('addCandidate', () => {
	it.each([
		['movie', { kind: 'movie', r: movie }, 'createMovie', '/movies/new'],
		['tv', { kind: 'tv', r: show }, 'createTvShow', '/tv/new'],
		['book', { kind: 'book', r: book }, 'createBook', '/books/new']
	] as const)('creates a %s and returns its page', async (_, c, fn, href) => {
		api[fn].mockResolvedValue({ id: 'new' });
		expect(await addCandidate(c)).toBe(href);
		expect(api[fn]).toHaveBeenCalledOnce();
	});
	it('creates books as wanted', async () => {
		api.createBook.mockResolvedValue({ id: 'b' });
		await addCandidate({ kind: 'book', r: book });
		expect(api.createBook.mock.calls[0][0]).toMatchObject({
			want: true,
			authors: [{ name: 'Frank Herbert' }]
		});
	});
});

describe('searchProviders', () => {
	it('orders tv, movies, books and reports a failing kind without hiding the rest', async () => {
		api.searchMovies.mockResolvedValue([movie]);
		api.searchTvShows.mockResolvedValue([show]);
		api.searchBooks.mockRejectedValue(Object.assign(new Error('no key'), { status: 400 }));
		const r = await searchProviders('dune', ['movie', 'tv', 'book'], { year: 2021 });
		expect(r.results.map((c) => c.kind)).toEqual(['tv', 'movie']);
		expect(r.errors).toEqual([{ kind: 'book', message: 'no key' }]);
		expect(api.searchMovies).toHaveBeenCalledWith('dune', { year: 2021, provider: undefined });
	});
	it('only searches the asked kinds', async () => {
		api.searchMovies.mockResolvedValue([]);
		await searchProviders('x', ['movie']);
		expect(api.searchTvShows).not.toHaveBeenCalled();
		expect(api.searchBooks).not.toHaveBeenCalled();
	});
});
