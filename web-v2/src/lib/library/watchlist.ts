import type { WatchlistEntry, WatchlistMediaType } from '#lib/api/tv.js';
import type { Tile } from '#lib/media/tile.js';
import { appLink } from '#lib/media/links.js';

export interface WatchlistRail {
	type: WatchlistMediaType;
	title: string;
	items: { entry: WatchlistEntry; tile: Tile }[];
}

const RAILS: { type: WatchlistMediaType; title: string }[] = [
	{ type: 'movie', title: 'Movies' },
	{ type: 'show', title: 'TV shows' }
];

export const entryKey = (e: Pick<WatchlistEntry, 'media_type' | 'media_id'>) =>
	`${e.media_type}:${e.media_id}`;

/** One rail per type, newest addition first, empty types left out. */
export function watchlistRails(entries: WatchlistEntry[]): WatchlistRail[] {
	const sorted = [...entries].sort((a, b) => b.added_at.localeCompare(a.added_at));
	return RAILS.map((r) => ({
		...r,
		items: sorted
			.filter((e) => e.media_type === r.type)
			.map((entry) => ({
				entry,
				tile: {
					key: entryKey(entry),
					href: appLink(entry.link),
					title: entry.title,
					meta: entry.subtitle ?? undefined,
					poster: entry.image_url
				}
			}))
	})).filter((r) => r.items.length);
}
