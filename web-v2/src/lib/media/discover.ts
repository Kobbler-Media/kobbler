import { route } from '#lib/shell/link.js';
import type { DiscoverItem, DiscoverResponse, StremioContinueItem } from '#lib/api/discover.js';
import type { RecentItem, WatchNextItem } from '#lib/api/types.js';
import { appLink } from './links.js';
import { dayTag, episodeLabel, formatLeft, joinMeta } from './format.js';
import type { Tile } from './tile.js';

export function discoverHref(
	i: Pick<DiscoverItem, 'media_type' | 'provider' | 'provider_id' | 'library_id'>
): string {
	if (i.library_id) {
		if (i.media_type === 'movie') return route('/movies/[id]', { id: i.library_id });
		if (i.media_type === 'tv') return route('/tv/[id]', { id: i.library_id });
		if (i.media_type === 'book') return route('/books/[id]', { id: i.library_id });
	}
	return route('/discover/[mediaType]/[provider]/[providerId]', {
		mediaType: i.media_type,
		provider: i.provider,
		providerId: i.provider_id
	});
}

function libraryStatus(i: DiscoverItem): Tile['status'] {
	if (i.is_in_library) return 'library';
	if (
		i.want_status === 'wanted' ||
		i.want_status === 'searching' ||
		i.want_status === 'downloading'
	)
		return 'wanted';
	return undefined;
}

const KIND = { movie: 'Movie', tv: 'TV series', book: 'Book' } as const;

export function discoverTile(i: DiscoverItem, eyebrow?: string): Tile {
	const href = discoverHref(i);
	return {
		key: `d:${i.media_type}:${i.provider}:${i.provider_id}`,
		href,
		title: i.title,
		poster: i.poster_url,
		backdrop: i.backdrop_url,
		status: libraryStatus(i),
		spot: {
			eyebrow,
			overview: i.description,
			facts: joinMeta(i.year, KIND[i.media_type], (i.genres ?? []).slice(0, 2).join(', ')),
			action: { label: 'More info', href }
		}
	};
}

export function watchNextTile(w: WatchNextItem): Tile {
	const href = appLink(w.link);
	const left =
		w.duration_seconds && w.position_seconds
			? formatLeft(w.duration_seconds - w.position_seconds)
			: undefined;
	return {
		key: `w:${w.media_type}:${w.media_id}`,
		href,
		title: w.title,
		meta: joinMeta(episodeLabel(w.subtitle), left),
		poster: w.image_url,
		backdrop: w.backdrop_url,
		logo: w.logo_url,
		progress: w.progress_percent,
		spot: {
			eyebrow: 'Up next',
			facts: episodeLabel(w.subtitle),
			action: {
				label: left ? `Resume · ${left.replace(' left', '')}` : 'Play',
				href,
				icon: 'play'
			},
			progressLabel: left
		}
	};
}

export function stremioTile(s: StremioContinueItem): Tile {
	const href = discoverHref(s);
	return {
		key: `s:${s.provider}:${s.provider_id}:${s.season ?? ''}:${s.episode ?? ''}`,
		href,
		title: s.title,
		meta: s.subtitle ?? undefined,
		poster: s.poster_url,
		backdrop: s.backdrop_url,
		progress: s.progress_percent,
		spot: {
			eyebrow: 'Continue from Stremio',
			overview: s.description,
			action: { label: 'More info', href }
		}
	};
}

/** Recently added, grouped by what it links to so a season drop is one card. */
export function recentTiles(items: RecentItem[], now = new Date()): Tile[] {
	const groups = new Map<string, RecentItem[]>();
	for (const r of items) {
		const g = groups.get(r.link);
		if (g) g.push(r);
		else groups.set(r.link, [r]);
	}
	return [...groups.values()].map((g) => {
		const first = g[0];
		const href = appLink(first.link);
		const meta =
			g.length > 1
				? `${g.length} new ${first.item_type === 'episode' ? 'episodes' : 'items'}`
				: episodeLabel(first.subtitle);
		return {
			key: `r:${first.link}`,
			href,
			title: first.title,
			meta,
			poster: first.image_url,
			backdrop: first.backdrop_url,
			tag: dayTag(first.added_at, now),
			spot: { eyebrow: 'Recently added', facts: meta, action: { label: 'Open', href } }
		};
	});
}

export interface HomeRow {
	key: string;
	title: string;
	shape: 'wide' | 'poster';
	tiles: Tile[];
	showStatus: boolean;
}

export function homeRows(d: DiscoverResponse, now = new Date()): HomeRow[] {
	const rows: HomeRow[] = [];
	const upNext = [...d.watch_next.map(watchNextTile), ...d.stremio_continue.map(stremioTile)];
	if (upNext.length)
		rows.push({
			key: 'up-next',
			title: 'Up next',
			shape: 'wide',
			tiles: upNext,
			showStatus: false
		});
	const recent = recentTiles(
		d.recently_added.filter((r) => r.item_type === 'movie' || r.item_type === 'episode'),
		now
	);
	if (recent.length)
		rows.push({
			key: 'recent',
			title: 'Recently added to your library',
			shape: 'poster',
			tiles: recent,
			showStatus: false
		});
	if (d.for_you.length)
		rows.push({
			key: 'for-you',
			title: 'For you',
			shape: 'poster',
			tiles: d.for_you.map((i) => {
				const t = discoverTile(i, 'For you');
				if (t.spot && i.because.length) t.spot.eyebrow = `Because you watched ${i.because[0]}`;
				return t;
			}),
			showStatus: true
		});
	for (const s of [...d.sections].sort((a, b) => a.sort_order - b.sort_order)) {
		const tiles = s.items
			.filter((i) => i.media_type !== 'book')
			.map((i) => discoverTile(i, s.title));
		if (tiles.length)
			rows.push({ key: s.section_key, title: s.title, shape: 'poster', tiles, showStatus: true });
	}
	return rows;
}
