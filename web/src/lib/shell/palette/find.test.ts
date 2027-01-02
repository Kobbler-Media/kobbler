import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));
const api = vi.hoisted(() => ({
	searchMovies: vi.fn(),
	searchTvShows: vi.fn(),
	searchBooks: vi.fn()
}));
vi.mock('#lib/api/index.js', () => api);

const { findTitles, takeTurns } = await import('./find.js');
import type { ResultItem } from './results.js';

const movie = (external_id: string, title: string, extra = {}) => ({
	provider: 'tmdb',
	external_id,
	title,
	year: 2021,
	genres: ['SF', 'Adventure', 'Drama'],
	poster_url: null,
	...extra
});
const book = (external_id: string | null, title: string, author = 'Frank Herbert') => ({
	provider: 'hardcover',
	external_id,
	title,
	authors: [author],
	publish_date: '1965-08-01',
	cover_url: null
});
const item = (href: string, status?: ResultItem['status'], title = 'Dune'): ResultItem => ({
	key: href,
	kind: '',
	title,
	href,
	status
});

beforeEach(() => {
	vi.clearAllMocks();
	api.searchMovies.mockResolvedValue([]);
	api.searchTvShows.mockResolvedValue([]);
	api.searchBooks.mockResolvedValue([]);
});

describe('findTitles', () => {
	it.each([
		['nothing known', {}, '/discover/movie/tmdb/1', undefined],
		['in the library', { library_id: 'm1', is_in_library: true }, '/movies/m1', 'library'],
		['wanted', { library_id: 'm1', want_status: 'wanted' }, '/movies/m1', 'wanted'],
		['only seen', { library_id: 'm1', want_status: 'pending' }, '/movies/m1', undefined]
	])('a movie: %s', async (_, extra, href, status) => {
		api.searchMovies.mockResolvedValue([movie('1', 'Dune', extra)]);
		const r = await findTitles('dune', ['movie']);
		expect(r.groups[0].items[0]).toMatchObject({ href, status, detail: '2021 · SF, Adventure' });
		expect(api.searchTvShows).not.toHaveBeenCalled();
	});

	it('folds one title from two providers into one row and prefers the one we have', async () => {
		api.searchMovies.mockResolvedValue([
			movie('1', 'Dune'),
			movie('9', 'DUNE', { provider: 'tvdb', library_id: 'm1', is_in_library: true }),
			movie('2', 'Dune', { year: 1984 })
		]);
		const r = await findTitles('dune', ['movie']);
		expect(r.groups[0].items.map((i) => i.href)).toEqual(['/movies/m1', '/discover/movie/tmdb/2']);
	});

	it("takes a book's library state from the API, and skips one it could not open", async () => {
		api.searchBooks.mockResolvedValue([
			{ ...book('b1', 'Dune'), library_id: 'own', is_in_library: true, want_status: 'none' },
			book('b2', 'Dune Messiah'),
			book(null, 'Dune Audio')
		]);
		const r = await findTitles('dune', ['book']);
		expect(r.groups[0].items.map((i) => [i.href, i.status, i.want?.id])).toEqual([
			['/books/own', 'library', undefined],
			['/discover/book/hardcover/b2', undefined, 'b2']
		]);
	});

	it('reports a failing kind without hiding the rest', async () => {
		api.searchMovies.mockResolvedValue([movie('1', 'Dune')]);
		api.searchBooks.mockRejectedValue(Object.assign(new Error('no key'), { status: 400 }));
		const r = await findTitles('dune', ['movie', 'tv', 'book']);
		expect(r.groups.map((g) => g.kind)).toEqual(['movie']);
		expect(r.errors).toEqual([{ kind: 'book', message: 'no key' }]);
	});
});

it('gives each kind a turn', () => {
	const groups = [
		{ kind: 'movie' as const, items: [item('/m/1'), item('/m/2'), item('/m/3')] },
		{ kind: 'tv' as const, items: [item('/t/1')] }
	];
	expect(takeTurns(groups).map((i) => i.href)).toEqual(['/m/1', '/t/1', '/m/2', '/m/3']);
});
