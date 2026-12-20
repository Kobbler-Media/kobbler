import { getDashboard } from '#lib/api/home.js';
import type {
	DashboardResponse,
	ReadNextItem,
	RecentBook,
	RecentMovie,
	RecentTvEntry,
	WatchNextItem
} from '#lib/api/types.js';
import { home } from '#lib/home/feed.svelte.js';
import { watchNextTile } from '#lib/media/discover.js';
import { dayTag, joinMeta } from '#lib/media/format.js';
import type { Tile } from '#lib/media/tile.js';
import { auth } from '#lib/state/auth.svelte.js';
import { recentList } from '#lib/library/recent.js';
import { route } from '#lib/shell/link.js';

export interface RailRow {
	key: 'next' | 'recent';
	title: string;
	shape: 'wide' | 'poster';
	tiles: Tile[];
	seeAll?: string;
}

export type RailKind = 'movies' | 'tv' | 'books' | 'audiobooks' | 'sports';

/** The rows a section can show, in order; the space for them is held while they load. */
export const RAILS: Record<RailKind, Omit<RailRow, 'tiles'>[]> = {
	movies: [
		{ key: 'next', title: 'Up next', shape: 'wide' },
		{
			key: 'recent',
			title: 'Recently added',
			shape: 'poster',
			seeAll: recentList.movies()
		}
	],
	tv: [
		{ key: 'next', title: 'Up next', shape: 'wide' },
		{
			key: 'recent',
			title: 'Recently added',
			shape: 'poster',
			seeAll: recentList.tv()
		}
	],
	books: [
		{ key: 'next', title: 'Continue reading', shape: 'poster' },
		{
			key: 'recent',
			title: 'Recently added',
			shape: 'poster',
			seeAll: recentList.books()
		}
	],
	audiobooks: [
		{ key: 'next', title: 'Continue listening', shape: 'poster' },
		{
			key: 'recent',
			title: 'Recently added',
			shape: 'poster',
			seeAll: recentList.audiobooks()
		}
	],
	sports: [
		{ key: 'next', title: 'Up next', shape: 'wide' },
		{ key: 'recent', title: 'Recently added', shape: 'poster' }
	]
};

const WATCH_TYPE = { movies: 'movie', tv: 'episode', sports: 'event' } as const;

function movieTile(m: RecentMovie, now: Date): Tile {
	return {
		key: m.id,
		href: route('/movies/[id]', { id: m.id }),
		title: m.title,
		meta: m.year ? String(m.year) : undefined,
		poster: m.poster_url,
		tag: dayTag(m.added_at, now)
	};
}

/** One card a show (or league), however many episodes arrived. */
function showTiles(rows: RecentTvEntry[], kind: 'tv' | 'sports', now: Date): Tile[] {
	const shows = new Map<string, RecentTvEntry[]>();
	for (const r of rows) shows.set(r.show_id, [...(shows.get(r.show_id) ?? []), r]);
	return [...shows.values()].map((eps) => {
		const e = eps[0];
		const one = e.episode_title || `Episode ${e.episode_identifier}`;
		return {
			key: e.show_id,
			href: route(kind === 'tv' ? '/tv/[id]' : '/sports/[id]', { id: e.show_id }),
			title: e.show_title,
			meta: eps.length > 1 ? `${eps.length} new ${kind === 'tv' ? 'episodes' : 'events'}` : one,
			poster: e.show_poster_url,
			tag: dayTag(e.added_at, now)
		};
	});
}

const bookHref = (kind: 'books' | 'audiobooks', id: string) =>
	route(kind === 'books' ? '/books/[id]' : '/audiobooks/[id]', { id });

function recentBookTile(b: RecentBook, kind: 'books' | 'audiobooks', now: Date): Tile {
	return {
		key: b.id,
		href: bookHref(kind, b.id),
		title: b.title,
		meta: b.authors || undefined,
		poster: b.cover_url,
		tag: dayTag(b.added_at, now)
	};
}

export function continueTile(r: ReadNextItem, kind: 'books' | 'audiobooks'): Tile {
	const pct = Math.round(r.progress_percent ?? 0);
	return {
		key: r.media_id,
		href: bookHref(kind, r.media_id),
		title: r.title,
		meta: joinMeta(pct ? `${pct}%` : null, r.subtitle),
		poster: r.image_url,
		progress: r.progress_percent
	};
}

/** Finished is 99.5 and up: the last pages of a book are often blank. */
export function inProgress(rows: ReadNextItem[], type: ReadNextItem['media_type']): ReadNextItem[] {
	return rows.filter((r) => r.media_type === type && (r.progress_percent ?? 0) < 99.5);
}

/** How far along each book being read is, by id. */
export async function readingProgress(
	type: ReadNextItem['media_type']
): Promise<Map<string, number>> {
	const rows = inProgress((await dashboard()).read_next, type);
	return new Map(rows.map((r) => [r.media_id, r.progress_percent ?? 0]));
}

export function railTiles(
	kind: RailKind,
	dash: DashboardResponse,
	watchNext: WatchNextItem[],
	now = new Date()
): Record<RailRow['key'], Tile[]> {
	if (kind === 'books' || kind === 'audiobooks') {
		const type = kind === 'books' ? 'book' : 'audiobook';
		const recent = kind === 'books' ? dash.recent_ebooks : dash.recent_audiobooks;
		return {
			next: inProgress(dash.read_next, type).map((r) => continueTile(r, kind)),
			recent: recent.map((b) => recentBookTile(b, kind, now))
		};
	}
	return {
		next: watchNext.filter((w) => w.media_type === WATCH_TYPE[kind]).map(watchNextTile),
		recent:
			kind === 'movies'
				? dash.recent_movies.map((m) => movieTile(m, now))
				: showTiles(kind === 'tv' ? dash.recent_tv : dash.recent_sports, kind, now)
	};
}

const FRESH_MS = 30_000;
let dash: { who?: string; at: number; data: Promise<DashboardResponse> } | null = null;

function dashboard(): Promise<DashboardResponse> {
	const who = auth.me?.email;
	if (dash && dash.who === who && Date.now() - dash.at < FRESH_MS) return dash.data;
	const data = getDashboard();
	const mine = (dash = { who, at: Date.now(), data });
	data.catch(() => dash === mine && (dash = null));
	return data;
}

/** A row that can't load is left out; the list under it doesn't depend on it. */
export async function loadRails(kind: RailKind): Promise<RailRow[]> {
	const watches = kind in WATCH_TYPE;
	const [d] = await Promise.all([dashboard(), watches ? home.open().catch(() => {}) : null]);
	const tiles = railTiles(kind, d, watches ? (home.discover?.watch_next ?? []) : []);
	return RAILS[kind].map((r) => ({ ...r, tiles: tiles[r.key] })).filter((r) => r.tiles.length);
}

const SEEN = 'kobbler.rails.';

/** Which rows this section had last time, so only their space is held while they load. */
export function rowsToExpect(kind: RailKind): Omit<RailRow, 'tiles'>[] {
	const seen = localStorage.getItem(SEEN + kind);
	return seen === null ? RAILS[kind] : RAILS[kind].filter((r) => seen.split(',').includes(r.key));
}

export function noteRows(kind: RailKind, rows: RailRow[]) {
	localStorage.setItem(SEEN + kind, rows.map((r) => r.key).join());
}
