import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));
const api = vi.hoisted(() => ({
	getDiscoverDetail: vi.fn(),
	wantMovie: vi.fn(),
	setTvShowAutoWant: vi.fn(),
	wantBook: vi.fn()
}));
const wantTitle = vi.hoisted(() => vi.fn());
vi.mock('#lib/api/index.js', () => api);
vi.mock('#lib/library/discoverDetail.js', () => ({
	libraryHref: (kind: string, id: string) => `/${kind}/${id}`,
	parseDiscoverDetail: (d: unknown) => d,
	wantTitle
}));
const { wantFound } = await import('./want.js');

beforeEach(() => vi.clearAllMocks());

describe('wantFound', () => {
	it.each([
		['movie', 'wantMovie', ['x']],
		['tv', 'setTvShowAutoWant', ['x', 'all']],
		['book', 'wantBook', ['x']]
	] as const)(
		'wants a %s the library already knows, without a second row',
		async (kind, fn, args) => {
			expect(await wantFound({ kind, provider: 'p', id: '1', libraryId: 'x' })).toBe(`/${kind}/x`);
			expect(api[fn]).toHaveBeenCalledWith(...args);
			expect(wantTitle).not.toHaveBeenCalled();
		}
	);

	it('creates an unknown title from its full record', async () => {
		api.getDiscoverDetail.mockResolvedValue({ title: 'Dune' });
		wantTitle.mockResolvedValue('/movies/new');
		expect(await wantFound({ kind: 'movie', provider: 'tmdb', id: '1' })).toBe('/movies/new');
		expect(api.getDiscoverDetail).toHaveBeenCalledWith('movie', 'tmdb', '1');
		expect(wantTitle).toHaveBeenCalledWith('movie', { title: 'Dune' });
	});
});
