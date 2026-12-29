import { describe, expect, it } from 'vitest';
import type {
	DashboardResponse,
	ReadNextItem,
	RecentTvEntry,
	WatchNextItem
} from '#lib/api/types.js';
import { continueTile, genreTiles, inProgress, railTiles } from './rails.js';

const read = (id: string, type: 'book' | 'audiobook', progress_percent: number | null) =>
	({
		media_id: id,
		media_type: type,
		title: id,
		subtitle: 'An author',
		image_url: null,
		progress_percent
	}) as ReadNextItem;

const episode = (show_id: string, n: number) =>
	({
		show_id,
		show_title: show_id,
		show_poster_url: null,
		episode_title: `Part ${n}`,
		episode_identifier: `S01E0${n}`,
		added_at: '2026-12-01T00:00:00Z'
	}) as RecentTvEntry;

const dash = (over: Partial<DashboardResponse>) =>
	({
		read_next: [],
		recent_movies: [],
		recent_tv: [],
		recent_sports: [],
		recent_ebooks: [],
		recent_audiobooks: [],
		...over
	}) as unknown as DashboardResponse;

describe('inProgress', () => {
	it.each([
		['half read', 50, 1],
		['not measured yet', null, 1],
		['nearly done', 99.4, 1],
		['finished', 99.5, 0]
	])('%s', (_, progress, kept) => {
		expect(inProgress([read('a', 'book', progress)], 'book')).toHaveLength(kept);
	});

	it('keeps to the one kind', () => {
		const rows = [read('a', 'book', 10), read('b', 'audiobook', 10)];
		expect(inProgress(rows, 'audiobook').map((r) => r.media_id)).toEqual(['b']);
	});
});

describe('continueTile', () => {
	it.each([
		[42.4, '42% · An author'],
		[0.2, 'An author'],
		[null, 'An author']
	])('%s percent', (progress, meta) => {
		expect(continueTile(read('a', 'book', progress), 'books').meta).toBe(meta);
	});

	it.each(['books', 'audiobooks'] as const)('opens in %s', (kind) => {
		expect(continueTile(read('a', 'book', 1), kind).href).toContain(`/${kind}/a`);
	});
});

describe('genreTiles', () => {
	it.each([
		['movies', 1, '1 movie', '/movies?filter=library&genre=Drama'],
		['movies', 1200, '1,200 movies', '/movies?filter=library&genre=Drama'],
		['tv', 2, '2 shows', '/tv?filter=library&genre=Drama']
	] as const)('%s with %i', (kind, count, meta, href) => {
		const [tile] = genreTiles(kind, [{ name: 'Drama', count, backdrop_url: '/art' }]);
		expect(tile).toMatchObject({ key: 'Drama', title: 'Drama', meta, backdrop: '/art' });
		expect(tile.href).toContain(href);
	});
});

describe('railTiles', () => {
	it('shows one card a show, however many episodes arrived', () => {
		const rows = [episode('one', 1), episode('two', 1), episode('one', 2)];
		const { recent } = railTiles('tv', dash({ recent_tv: rows }), []);
		expect(recent.map((t) => [t.key, t.meta])).toEqual([
			['one', '2 new episodes'],
			['two', 'Part 1']
		]);
	});

	it.each([
		['movies', 0],
		['tv', 0],
		['sports', 0]
	] as const)('leaves other kinds out of Up next for %s', (kind, n) => {
		const other = { media_type: kind === 'movies' ? 'episode' : 'movie' } as WatchNextItem;
		expect(railTiles(kind, dash({}), [other]).next).toHaveLength(n);
	});
});
