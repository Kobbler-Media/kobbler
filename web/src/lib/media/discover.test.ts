import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));

const { discoverHref, homeRows, opening, recentTiles, releaseDay, watchNextTile } =
	await import('./discover.js');
import type { StremioContinueItem } from '#lib/api/discover.js';
import type { RecentItem, WatchNextItem } from '#lib/api/types.js';

const recent = (
	link: string,
	added_at: string,
	item_type: RecentItem['item_type'] = 'episode'
): RecentItem => ({
	item_type,
	id: link + added_at,
	title: 'Show',
	subtitle: 'S1 E1 · Pilot',
	image_url: null,
	backdrop_url: null,
	link,
	added_at,
	watched: false
});

describe('releaseDay', () => {
	const now = new Date(2026, 11, 31, 12);
	it.each([
		['2026-12-30', 'Yesterday'],
		['2026-02-08', '8 Feb'],
		['2025-12-08', '8 Dec 2025'],
		['1999-05-02', '2 May 1999']
	])('%s', (day, want) => expect(releaseDay(day, now)).toBe(want));
});

describe('discoverHref', () => {
	it('links library items to the library page', () => {
		expect(
			discoverHref({ media_type: 'movie', provider: 'tmdb', provider_id: '9', library_id: 'm1' })
		).toBe('/movies/m1');
		expect(
			discoverHref({ media_type: 'tv', provider: 'tmdb', provider_id: '9', library_id: 't1' })
		).toBe('/tv/t1');
	});
	it('links everything else to the discover detail', () => {
		expect(
			discoverHref({ media_type: 'tv', provider: 'tmdb', provider_id: '9', library_id: null })
		).toBe('/discover/tv/tmdb/9');
	});
	it('encodes ids that are paths, as OpenLibrary gives', () => {
		expect(
			discoverHref({ media_type: 'book', provider: 'openlibrary', provider_id: '/works/OL1W' })
		).toBe('/discover/book/openlibrary/%2Fworks%2FOL1W');
	});
});

describe('recentTiles', () => {
	it('groups episodes of the same show and counts them', () => {
		const now = new Date(2026, 11, 17, 12);
		const tiles = recentTiles(
			[
				recent('/tv/s1', new Date(2026, 11, 16, 9).toISOString()),
				recent('/tv/s1', new Date(2026, 11, 16, 8).toISOString()),
				recent('/movies/m1', new Date(2026, 11, 8).toISOString(), 'movie')
			],
			now
		);
		expect(tiles.map((t) => [t.href, t.meta, t.tag])).toEqual([
			['/tv/s1', '2 new episodes', 'Yesterday'],
			['/movies/m1', 'S1 E1 · Pilot', '8 Dec']
		]);
	});
});

const empty = {
	watch_next: [],
	recently_added: [],
	stremio_continue: [],
	for_you: [],
	sections: [],
	read_next: [],
	next_in_series: [],
	recent_ebooks: [],
	recent_audiobooks: [],
	recent_sports: []
};

const next = (w: Partial<WatchNextItem> = {}): WatchNextItem => ({
	media_type: 'episode',
	media_id: 'e1',
	title: 'Cape Fear',
	subtitle: 'S1 E2 · Pilot',
	image_url: null,
	backdrop_url: null,
	logo_url: null,
	link: '/tv/episodes/e1',
	progress_percent: null,
	position_seconds: null,
	duration_seconds: null,
	updated_at: '2026-12-20T00:00:00Z',
	is_in_library: true,
	...w
});

describe('watchNextTile', () => {
	it.each([
		['an episode', next(), 'Play', '/play/episode/e1', '/tv/episodes/e1'],
		[
			'a film part way through',
			next({
				media_type: 'movie',
				media_id: 'm1',
				link: '/movies/m1',
				position_seconds: 600,
				duration_seconds: 4200
			}),
			'Resume · 1h 0m',
			'/play/movie/m1',
			'/movies/m1'
		]
	])('%s plays from the hero and has its page beside it', (_, w, label, play, page) => {
		const { href, spot } = watchNextTile(w);
		expect([spot?.action?.label, spot?.action?.href]).toEqual([label, play]);
		expect([href, spot?.details?.href]).toEqual([page, page]);
	});
});

describe('opening', () => {
	const recently_added = [recent('/tv/s1', new Date().toISOString())];
	const sections = [
		{
			title: 'Popular',
			section_key: 'p',
			sort_order: 1,
			items: [{ provider: 'tmdb', provider_id: '2', media_type: 'tv' as const, title: 'y' }]
		}
	];
	it.each([
		['the first thing up next', { watch_next: [next()], recently_added, sections }, 'w:episode:e1'],
		['what was just added', { watch_next: [], recently_added, sections }, 'r:/tv/s1'],
		['a discover title', { watch_next: [], recently_added: [], sections }, 'd:tv:tmdb:2'],
		['nothing', { watch_next: [], recently_added: [], sections: [] }, undefined]
	])('%s', (_, d, want) => {
		expect(opening(homeRows({ ...empty, ...d }))?.key).toBe(want);
	});
});

describe('homeRows', () => {
	it('orders up next, recent, for you, then sections by sort_order and drops empty rows', () => {
		const rows = homeRows({
			...empty,
			recently_added: [recent('/tv/s1', new Date().toISOString())],
			sections: [
				{
					title: 'B',
					section_key: 'b',
					sort_order: 2,
					items: [{ provider: 'tmdb', provider_id: '1', media_type: 'movie', title: 'x' }]
				},
				{
					title: 'A',
					section_key: 'a',
					sort_order: 1,
					items: [{ provider: 'tmdb', provider_id: '2', media_type: 'tv', title: 'y' }]
				},
				{
					title: 'Books',
					section_key: 'bk',
					sort_order: 0,
					items: [{ provider: 'hc', provider_id: '3', media_type: 'book', title: 'z' }]
				}
			]
		});
		expect(rows.map((r) => r.key)).toEqual(['recent', 'a', 'b']);
	});
});

describe('Continue watching from Stremio', () => {
	const item = {
		provider: 'tmdb',
		provider_id: '202',
		media_type: 'tv' as const,
		title: 'Resumed Show',
		year: 2020,
		identifiers: { imdb_id: 'tt202' },
		subtitle: null,
		progress_percent: null
	};
	const rowsOf = (over: Partial<StremioContinueItem> = {}) =>
		homeRows({
			...empty,
			recently_added: [recent('/tv/s1', new Date().toISOString())],
			stremio_continue: [{ ...item, ...over }],
			for_you: [{ ...item, because: [], because_items: [] }]
		});

	it('sits between Recently added and For you', () => {
		expect(rowsOf().map((r) => [r.key, r.title])).toEqual([
			['recent', 'Recently added to your library'],
			['stremio', 'Continue watching from Stremio'],
			['for-you', 'For you']
		]);
	});

	it.each([
		[
			'an episode part way through',
			{ subtitle: 'S01E05 - Pilot', progress_percent: 40 },
			{ meta: 'S1 E5 · Pilot', progress: 40, tag: undefined }
		],
		['a new episode', { subtitle: 'New · S01E06 - Next' }, { meta: 'S1 E6 · Next', tag: 'New' }],
		['a title without an episode', {}, { meta: '2020', href: '/discover/tv/tmdb/202' }],
		['a title in the library', { library_id: 't1' }, { href: '/tv/t1' }]
	])('%s', (_, over, want) => {
		const row = rowsOf(over).find((r) => r.key === 'stremio');
		expect(row?.tiles[0]).toMatchObject(want);
	});
});

describe('the end of Recently added', () => {
	const now = new Date().toISOString();
	const films = '/movies?filter=library&sort=created_at';
	const shows = '/tv?filter=library&sort=file_date_desc';
	it.each([
		[
			'films and episodes',
			[recent('/movies/m1', now, 'movie'), recent('/tv/s1', now)],
			[films, shows]
		],
		['films alone', [recent('/movies/m1', now, 'movie')], [films]],
		['episodes alone', [recent('/tv/s1', now)], [shows]]
	])('%s', (_, recently_added, want) => {
		const [row] = homeRows({ ...empty, recently_added });
		expect(row.ends?.map((e) => e.href)).toEqual(want);
	});
});

it('New Releases dates and rates its titles, and a row with a whole list behind it ends in it', () => {
	const item = {
		provider: 'tmdb',
		provider_id: '1',
		media_type: 'movie' as const,
		title: 'x',
		rating: 7.66
	};
	const unrated = { ...item, provider_id: '2', release_date: '2020-12-08', rating: 0 };
	const sections = [
		{
			title: 'New Releases',
			section_key: 'new_releases',
			sort_order: 0,
			see_all: { list: 'new' as const, params: {} },
			items: [{ ...item, release_date: '2020-12-08' }, unrated]
		},
		{ title: 'Kids', section_key: 'kids_movies', sort_order: 1, items: [item] },
		{
			title: 'Popular on Netflix',
			section_key: 'service_8',
			sort_order: 2,
			see_all: { list: 'popular' as const, params: { service: '8', min_score: '7' } },
			items: [item]
		},
		{
			title: 'Trending TV Shows',
			section_key: 'trending_tv',
			sort_order: 3,
			see_all: { list: 'trending' as const, params: { type: 'tv' } },
			items: [item]
		}
	];
	const [fresh, kids, netflix, trending] = homeRows({ ...empty, sections });
	expect(fresh.ends).toEqual([{ label: 'See all', href: '/discover/new' }]);
	expect(fresh.tiles[0].meta).toBe('8 Dec 2020');
	expect(fresh.tiles.map((t) => t.score)).toEqual([7.66, undefined]);
	expect(kids.tiles[0].score).toBeUndefined();
	expect([kids.ends, kids.tiles[0].meta]).toEqual([undefined, undefined]);
	expect(netflix.ends).toEqual([{ label: 'See all', href: '/discover/popular?service=8&score=7' }]);
	expect(trending.ends).toEqual([{ label: 'See all', href: '/discover/trending?filter=tv' }]);
});

it('shows a title the server lists twice once, since a repeat would take the page down', () => {
	const item = {
		provider: 'tmdb',
		provider_id: '687163',
		media_type: 'movie' as const,
		title: 'Project Hail Mary'
	};
	const [row] = homeRows({
		...empty,
		sections: [
			{
				title: 'Popular',
				section_key: 'popular_movies',
				sort_order: 0,
				items: [item, { ...item, provider_id: '1' }, item]
			}
		]
	});
	expect(row.tiles.map((t) => t.key)).toEqual(['d:movie:tmdb:687163', 'd:movie:tmdb:1']);
});
