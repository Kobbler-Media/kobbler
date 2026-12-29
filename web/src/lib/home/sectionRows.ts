import type { DiscoverResponse, NextInSeries } from '#lib/api/discover.js';
import type { ReadNextItem, RecentBook, RecentTvEntry } from '#lib/api/types.js';
import { recentList } from '#lib/library/recent.js';
import type { HomeRow } from '#lib/media/discover.js';
import { dayTag, joinMeta } from '#lib/media/format.js';
import type { Tile } from '#lib/media/tile.js';
import { link, route } from '#lib/shell/link.js';

type BookKind = ReadNextItem['media_type'];

const bookHref = (kind: BookKind, id: string) =>
	kind === 'audiobook' ? route('/audiobooks/[id]', { id }) : route('/books/[id]', { id });

const open = (kind: BookKind, href: string, label = 'Open') => ({
	label,
	href,
	icon: kind === 'audiobook' ? ('listen' as const) : ('read' as const)
});

function readNextTile(r: ReadNextItem): Tile {
	const href = bookHref(r.media_type, r.media_id);
	const label = r.media_type === 'audiobook' ? 'Keep listening' : 'Keep reading';
	return {
		key: `b:${r.media_id}`,
		href,
		title: r.title,
		meta: r.subtitle ?? undefined,
		poster: r.image_url,
		progress: r.progress_percent,
		spot: {
			eyebrow: label,
			facts: r.subtitle ?? undefined,
			action: open(r.media_type, href, label)
		}
	};
}

function nextInSeriesTile(b: NextInSeries): Tile {
	const href = bookHref(b.media_type, b.id);
	const meta = `${b.series_name}, book ${b.series_index}`;
	return {
		key: `s:${b.id}`,
		href,
		title: b.title,
		meta,
		poster: b.cover_url,
		spot: { eyebrow: 'Next in your series', facts: meta, action: open(b.media_type, href) }
	};
}

const recentBookTile =
	(kind: BookKind, now: Date) =>
	(b: RecentBook): Tile => {
		const href = bookHref(kind, b.id);
		return {
			key: `${kind}:${b.id}`,
			href,
			title: b.title,
			meta: b.authors,
			poster: b.cover_url,
			tag: dayTag(b.added_at, now),
			spot: { eyebrow: 'Recently added', facts: b.authors, action: open(kind, href) }
		};
	};

const covers = (key: string, title: string, tiles: Tile[], ends?: HomeRow['ends']): HomeRow[] =>
	tiles.length ? [{ key, title, shape: 'poster', covers: true, tiles, badge: 'none', ends }] : [];

export function readingRows(d: DiscoverResponse, now: Date): HomeRow[] {
	const kinds = new Set(d.read_next.map((r) => r.media_type));
	const title =
		kinds.size > 1
			? 'Keep reading and listening'
			: kinds.has('audiobook')
				? 'Keep listening'
				: 'Keep reading';
	return [
		...covers('read-next', title, d.read_next.map(readNextTile)),
		...covers('next-in-series', 'Next in your series', d.next_in_series.map(nextInSeriesTile)),
		...covers(
			'recent-audiobooks',
			'New audiobooks',
			d.recent_audiobooks.map(recentBookTile('audiobook', now)),
			[{ label: 'All audiobooks', href: recentList.audiobooks() }]
		),
		...covers('recent-books', 'New books', d.recent_ebooks.map(recentBookTile('book', now)), [
			{ label: 'All books', href: recentList.books() }
		])
	];
}

function eventTile(e: RecentTvEntry, now: Date): Tile {
	const href = route('/sports/events/[id]', { id: e.episode_id });
	const facts = joinMeta(e.show_title, e.season_identifier);
	return {
		key: `e:${e.episode_id}`,
		href,
		title: e.episode_title ?? e.show_title,
		meta: e.show_title,
		poster: e.show_poster_url,
		backdrop: e.show_backdrop_url,
		tag: dayTag(e.added_at, now),
		spot: { eyebrow: 'Latest from your leagues', facts, action: { label: 'Open', href } }
	};
}

export function sportRows(d: DiscoverResponse, now: Date): HomeRow[] {
	const tiles = d.recent_sports.map((e) => eventTile(e, now));
	return tiles.length
		? [
				{
					key: 'recent-sports',
					title: 'Latest from your leagues',
					shape: 'wide',
					tiles,
					badge: 'none',
					ends: [{ label: 'All sports', href: link('/sports') }]
				}
			]
		: [];
}
