import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));
const api = vi.hoisted(() => ({
	addDiscoverTitle: vi.fn(),
	addDiscoverToWatchlist: vi.fn(),
	addToShelf: vi.fn(),
	bulkUpdateSeasonWatchState: vi.fn(),
	bulkUpdateShowWatchState: vi.fn(),
	updateEpisodeWatchState: vi.fn(),
	updateMovieWatchState: vi.fn(),
	updateReadingData: vi.fn(),
	updateTvShowRating: vi.fn(),
	createMovie: vi.fn(),
	createTvShow: vi.fn(),
	setTvShowAutoWant: vi.fn(),
	wantBook: vi.fn(),
	wantDiscoverEpisode: vi.fn(),
	wantDiscoverSeason: vi.fn(),
	wantMovie: vi.fn()
}));
vi.mock('#lib/api/index.js', () => api);

const m = await import('./discoverDetail.js');

const movieDetail = {
	media_type: 'movie',
	provider: 'tmdb',
	details: {
		title: 'Dune',
		year: 2021,
		overview: 'Sand',
		poster_url: '/p',
		backdrop_url: '/b',
		logo_url: '/l',
		genres: ['SF'],
		runtime: 155,
		identifiers: { tmdb_id: '438631', imdb_id: null },
		cast: [{ name: 'Zendaya', character: 'Chani' }]
	}
};
const bookDetail = {
	media_type: 'book',
	provider: 'openlibrary',
	details: {
		title: 'Dune',
		authors: ['Frank Herbert'],
		cover_url: '/c',
		publish_date: '1965',
		page_count: 605,
		isbn: '9',
		identifiers: { openlibrary: '/works/OL1W' }
	}
};

beforeEach(() => vi.clearAllMocks());

describe('parseDiscoverDetail', () => {
	it('reads a TMDB movie', () => {
		const t = m.parseDiscoverDetail(movieDetail);
		expect(t).toMatchObject({
			title: 'Dune',
			year: 2021,
			description: 'Sand',
			logoUrl: '/l',
			runtime: 155,
			identifiers: { tmdb_id: '438631' }
		});
		expect(t.cast).toHaveLength(1);
	});
	it('reads a book: cover as poster, year from the publish date', () => {
		expect(m.parseDiscoverDetail(bookDetail)).toMatchObject({
			posterUrl: '/c',
			year: 1965,
			authors: ['Frank Herbert'],
			pageCount: 605
		});
	});
	it.each([
		['ended', 'Ended'],
		['Returning Series', 'Returning'],
		['Canceled', 'Canceled'],
		['Released', null]
	])('puts status %s in plain words', (status, want) => {
		const d = { media_type: 'tv', provider: 'tmdb', details: { title: 'X', status } };
		expect(m.parseDiscoverDetail(d).status).toBe(want);
	});
	it('survives an empty record', () => {
		expect(
			m.parseDiscoverDetail({ media_type: 'tv', provider: 'tmdb', details: {} })
		).toMatchObject({ title: '', seasons: [], cast: [] });
	});
});

describe('listedSeasons', () => {
	it('puts specials last', () => {
		expect(
			m
				.listedSeasons([{ season_number: 0 }, { season_number: 2 }, { season_number: 1 }])
				.map((s) => s.season_number)
		).toEqual([1, 2, 0]);
		expect(m.seasonLabel({ season_number: 0 })).toBe('Specials');
		expect(m.seasonLabel({ season_number: 3 })).toBe('Season 3');
	});
});

describe('wantTitle', () => {
	const t = m.parseDiscoverDetail(movieDetail);
	it('creates and wants a movie', async () => {
		api.createMovie.mockResolvedValue({ id: 'm1' });
		expect(await m.wantTitle('movie', t)).toBe('/movies/m1');
		expect(api.wantMovie).toHaveBeenCalledWith('m1');
	});
	it('creates a show that wants every episode', async () => {
		api.createTvShow.mockResolvedValue({ id: 's1' });
		expect(await m.wantTitle('tv', t)).toBe('/tv/s1');
		expect(api.setTvShowAutoWant).toHaveBeenCalledWith('s1', 'all');
	});
});

describe('watchlist and episode wants', () => {
	const t = m.parseDiscoverDetail(movieDetail);
	it('adds to the watchlist and lands on the right page', async () => {
		api.addDiscoverToWatchlist.mockResolvedValue({ media_type: 'show', media_id: 's9' });
		expect(await m.watchlistTitle('tv', 'tmdb', '1', t)).toBe('/tv/s9');
		expect(api.addDiscoverToWatchlist.mock.calls[0][0]).toMatchObject({
			media_type: 'tv',
			provider: 'tmdb',
			provider_id: '1',
			title: 'Dune'
		});
	});
	it('wants one episode', async () => {
		api.wantDiscoverEpisode.mockResolvedValue({ show_id: 's2', episode_id: 'e5' });
		expect(await m.wantEpisode('tmdb', '1', t, 2, 5)).toEqual({ href: '/tv/s2', episodeId: 'e5' });
		expect(api.wantDiscoverEpisode.mock.calls[0][0]).toMatchObject({
			season_number: 2,
			episode_number: 5
		});
	});
	it.each([
		[{ newly_wanted: 3, already_have: 1, already_wanted: 0 }, 'Wanted 3 episodes of Season 1'],
		[{ newly_wanted: 1, already_have: 0, already_wanted: 0 }, 'Wanted 1 episode of Season 1'],
		[
			{ newly_wanted: 0, already_have: 4, already_wanted: 2 },
			'Nothing new to want in Season 1: 4 in your library, 2 already wanted'
		]
	])('season message %#', (r, want) => expect(m.seasonWantMessage('Season 1', r)).toBe(want));
});

describe('what needs a place in the library first', () => {
	const t = {
		...m.parseDiscoverDetail(movieDetail),
		seasons: [{ season_number: 0 }, { season_number: 1 }]
	};
	const show = { kind: 'tv', provider: 'tmdb', providerId: '5', title: t } as const;
	const film = { ...show, kind: 'movie' } as const;
	const book = {
		kind: 'book',
		provider: 'openlibrary',
		providerId: '/works/OL1W',
		title: m.parseDiscoverDetail(bookDetail)
	} as const;
	const sent = () => api.addDiscoverTitle.mock.calls[0][0];

	beforeEach(() => {
		api.addDiscoverTitle.mockImplementation(
			async (p: { media_type: string; seasons: number[] }) => ({
				media_type: p.media_type === 'tv' ? 'show' : p.media_type,
				media_id: 'id',
				seasons: p.seasons.map((n) => ({
					season_id: `s${n}`,
					season_number: n,
					episodes: [{ episode_id: `e${n}-1`, episode_number: 1 }]
				}))
			})
		);
	});

	it('a show is marked watched with every season it lists', async () => {
		expect(await m.watchedTitle(show)).toBe('/tv/id');
		expect(sent()).toMatchObject({ media_type: 'tv', provider_id: '5', seasons: [1, 0] });
		expect(api.bulkUpdateShowWatchState).toHaveBeenCalledWith('id', true);
	});

	it('a film is marked watched', async () => {
		expect(await m.watchedTitle(film)).toBe('/movies/id');
		expect(api.updateMovieWatchState).toHaveBeenCalledWith(
			'id',
			expect.objectContaining({ watched: true })
		);
	});

	it.each([
		['a show', show, () => expect(api.updateTvShowRating).toHaveBeenCalledWith('id', 4)],
		[
			'a film',
			film,
			() => expect(api.updateMovieWatchState).toHaveBeenCalledWith('id', { rating: 4 })
		],
		['a book', book, () => expect(api.updateReadingData).toHaveBeenCalledWith('id', { rating: 4 })]
	])('%s is rated', async (_, which, check) => {
		await m.rateTitle(which, 4);
		expect(sent().seasons).toEqual([]);
		check();
	});

	it.each([
		['wanted', () => m.wantBookTitle(book), () => expect(api.wantBook).toHaveBeenCalledWith('id')],
		[
			'finished',
			() => m.finishedBook(book),
			() => expect(api.updateReadingData).toHaveBeenCalledWith('id', { status: 'finished' })
		],
		[
			'put on a shelf',
			() => m.shelvedBook(book, 'shelf'),
			() => expect(api.addToShelf).toHaveBeenCalledWith('shelf', ['id'])
		]
	])('a book is %s, and its library page opens', async (_, act, check) => {
		expect(await act()).toBe('/books/id');
		expect(sent()).toMatchObject({
			media_type: 'book',
			provider: 'openlibrary',
			provider_id: '/works/OL1W',
			title: 'Dune',
			poster_url: '/c',
			authors: ['Frank Herbert'],
			page_count: 605
		});
		check();
	});

	it.each([
		['a show', show, '/tv/id'],
		['a film', film, '/movies/id'],
		['a book', book, '/books/id']
	])('%s opens on its Manage tab', async (_, which, page) =>
		expect(await m.manageTitle(which)).toBe(`${page}?tab=manage`)
	);

	it('one season is marked watched, and its page opens on it', async () => {
		expect(await m.watchedSeason(show, 1)).toBe('/tv/id?season=1');
		expect(sent().seasons).toEqual([1]);
		expect(api.bulkUpdateSeasonWatchState).toHaveBeenCalledWith('s1', true);
	});

	it('one episode is marked watched', async () => {
		expect(await m.watchedEpisode(show, 1, 1)).toBe('/tv/id?season=1');
		expect(api.updateEpisodeWatchState).toHaveBeenCalledWith(
			'e1-1',
			expect.objectContaining({ watched: true })
		);
	});

	it('an episode the provider has dropped is an error, not a silent nothing', async () => {
		await expect(m.watchedEpisode(show, 1, 9)).rejects.toThrow();
		expect(api.updateEpisodeWatchState).not.toHaveBeenCalled();
	});

	it('nothing follows an add that failed', async () => {
		api.addDiscoverTitle.mockRejectedValue(new Error('down'));
		await expect(m.watchedTitle(show)).rejects.toThrow('down');
		expect(api.bulkUpdateShowWatchState).not.toHaveBeenCalled();
	});
});
