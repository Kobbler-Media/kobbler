import type { UpcomingItem } from '#lib/api/discover.js';
import type { WatchlistEntry } from '#lib/api/tv.js';
import type { HideTarget } from '#lib/home/hide.js';
import { comingLabel } from '#lib/manage/calendar.js';
import { appLink } from '#lib/media/links.js';
import { episodeLabel } from '#lib/media/format.js';
import type { Tile } from '#lib/media/tile.js';

/** The watchlist as covers, newest addition first. */
export function watchlistTiles(entries: WatchlistEntry[]): { entry: WatchlistEntry; tile: Tile }[] {
	return [...entries]
		.sort((a, b) => b.added_at.localeCompare(a.added_at))
		.map((entry) => ({
			entry,
			tile: {
				key: `${entry.media_type}:${entry.media_id}`,
				href: appLink(entry.link),
				title: entry.title,
				meta: entry.subtitle ?? showMeta(entry),
				poster: entry.image_url
			}
		}));
}

function showMeta({ media_type, link }: WatchlistEntry): string | undefined {
	if (media_type !== 'show') return undefined;
	return link.startsWith('/sports/') ? 'Sports league' : 'TV show';
}

const HIDE_AS = { movie: 'movie', tv: 'episode', sport: 'event' } as const;

/** What joins Up next later, tagged with the day it comes out. Dismissing one works like
 *  dismissing it from Up next. */
export function upcomingTiles(
	items: UpcomingItem[],
	today?: string
): { tile: Tile; target: HideTarget }[] {
	return items.map((i) => ({
		target: {
			kind: 'up-next',
			media_type: HIDE_AS[i.media_type],
			media_id: i.id
		},
		tile: {
			key: `u:${i.media_type}:${i.id}`,
			href: appLink(i.link),
			title: i.title,
			meta: episodeLabel(i.subtitle),
			poster: i.image_url,
			backdrop: i.backdrop_url,
			logo: i.logo_url,
			tag: comingLabel(i.date, today)
		}
	}));
}
