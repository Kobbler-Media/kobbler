import { link, route } from '#lib/shell/link.js';
import { addPage } from '#lib/state/addPage.js';
import { recentList } from '#lib/library/recent.js';
import type {
	DiscoverBrowse,
	DiscoverItem,
	DiscoverResponse,
	DiscoverSection,
	ForYouItem,
	ListNarrowing,
	SeeAll,
	StremioContinueItem
} from '#lib/api/discover.js';
import type { RecentItem, WatchNextItem } from '#lib/api/types.js';
import { appLink } from './links.js';
import { dayTag, episodeLabel, formatLeft, joinMeta } from './format.js';
import { isActivelyWanted } from './status.js';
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
		providerId: encodeURIComponent(i.provider_id)
	});
}

function libraryStatus(i: DiscoverItem): Tile['status'] {
	if (i.is_in_library) return 'library';
	return isActivelyWanted(i.want_status) ? 'wanted' : undefined;
}

/** The day alone, so it isn't read as midnight UTC, which is the day before in the Americas. */
export function releaseDay(date: string, now = new Date()): string {
	const day = dayTag(`${date}T00:00`, now);
	const year = date.slice(0, 4);
	return year === String(now.getFullYear()) || !/^\d/.test(day) ? day : `${day} ${year}`;
}

const KIND = { movie: 'Movie', tv: 'TV series', book: 'Book' } as const;

export function discoverTile(i: DiscoverItem, eyebrow?: string): Tile {
	const href = discoverHref(i);
	return {
		key: `d:${i.media_type}:${i.provider}:${i.provider_id}`,
		href,
		title: i.title,
		meta: i.release_date ? releaseDay(i.release_date) : undefined,
		// TMDB gives 0 to a title nobody has rated.
		score: (i.release_date && i.media_type !== 'book' && i.rating) || undefined,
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
				label: left ? `Resume · ${left.replace(' left', '')}` : w.is_in_library ? 'Play' : 'Stream',
				href: route('/play/[kind]/[id]', { kind: w.media_type, id: w.media_id }),
				icon: 'play'
			},
			details: { label: 'Details', href },
			progressLabel: left
		}
	};
}

const STREMIO_TITLE = 'Continue watching from Stremio';
const NEW_EPISODE = 'New · ';

export function stremioTile(i: StremioContinueItem): Tile {
	const tile = discoverTile(i, STREMIO_TITLE);
	const isNew = i.subtitle?.startsWith(NEW_EPISODE);
	const episode = episodeLabel(isNew ? i.subtitle?.slice(NEW_EPISODE.length) : i.subtitle);
	return {
		...tile,
		// For you can hold the same title, and hiding it there is a different request.
		key: `stremio:${i.identifiers.imdb_id}`,
		meta: episode ?? i.year?.toString(),
		tag: isNew ? 'New' : undefined,
		progress: i.progress_percent,
		spot: { ...tile.spot, facts: episode ?? tile.spot?.facts }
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

/** Films and shows have a list each, so a row with both ends in two cards. */
function recentEnds(items: RecentItem[]): { label: string; href: string }[] {
	const has = (type: RecentItem['item_type']) => items.some((r) => r.item_type === type);
	return [
		...(has('movie') ? [{ label: 'All movies', href: recentList.movies() }] : []),
		...(has('episode') ? [{ label: 'All shows', href: recentList.tv() }] : [])
	];
}

export interface HomeRow {
	key: string;
	title: string;
	shape: 'wide' | 'poster';
	tiles: Tile[];
	badge: 'discover' | 'none';
	/** Book covers, which may be square. */
	covers?: boolean;
	/** Cards at the end of the row that open the whole list. */
	ends?: { label: string; href: string }[];
}

/** What the page opens on: the thing most likely wanted, as in kobapp. */
export const opening = (rows: HomeRow[]): Tile | undefined => rows[0]?.tiles[0];

const LIST_PAGES = {
	new: '/discover/new',
	popular: '/discover/popular',
	upcoming: '/discover/upcoming',
	trending: '/discover/trending'
} as const;

/** What a list page calls the few things the API has a longer name for. */
export const URL_NAMES: Partial<Record<keyof ListNarrowing, string>> = {
	type: 'filter',
	min_score: 'score',
	min_votes: 'votes'
};

export const listHref = ({ list, params }: SeeAll) =>
	link(
		LIST_PAGES[list],
		Object.fromEntries(
			Object.entries(params).map(([k, v]) => [URL_NAMES[k as keyof ListNarrowing] ?? k, v])
		)
	);

export function homeRows(d: DiscoverResponse, now = new Date()): HomeRow[] {
	const rows: HomeRow[] = [];
	const upNext = d.watch_next.map(watchNextTile);
	if (upNext.length)
		rows.push({
			key: 'up-next',
			title: 'Up next',
			shape: 'wide',
			tiles: upNext,
			badge: 'none',
			ends: [{ label: 'See all', href: link('/watchlist') }]
		});
	const added = d.recently_added.filter(
		(r) => r.item_type === 'movie' || r.item_type === 'episode'
	);
	const recent = recentTiles(added, now);
	if (recent.length)
		rows.push({
			key: 'recent',
			title: 'Recently added to your library',
			shape: 'poster',
			tiles: recent,
			badge: 'none',
			ends: recentEnds(added)
		});
	if (d.stremio_continue.length)
		rows.push({
			key: 'stremio',
			title: STREMIO_TITLE,
			shape: 'poster',
			tiles: d.stremio_continue.map(stremioTile),
			badge: 'discover'
		});
	return [...rows, ...forYouRow(d.for_you), ...listRows(d.sections)];
}

function forYouRow(picks: ForYouItem[]): HomeRow[] {
	if (!picks.length) return [];
	const tiles = picks.map((i) => {
		const t = discoverTile(i, 'For you');
		if (t.spot && i.because.length) t.spot.eyebrow = `Because you watched ${i.because[0]}`;
		return t;
	});
	return [{ key: 'for-you', title: 'For you', shape: 'poster', tiles, badge: 'discover' }];
}

export const browseRows = (d: DiscoverBrowse): HomeRow[] => [
	...forYouRow(d.for_you),
	...listRows(d.rows)
];

function listRows(sections: DiscoverSection[]): HomeRow[] {
	const rows: HomeRow[] = [];
	for (const s of [...sections].sort((a, b) => a.sort_order - b.sort_order)) {
		const listed = s.items
			.filter((i) => i.media_type !== 'book')
			.map((i) => discoverTile(i, s.title));
		const tiles = addPage([], listed, (t) => t.key);
		if (tiles.length)
			rows.push({
				key: s.section_key,
				title: s.title,
				shape: 'poster',
				tiles,
				badge: 'discover',
				ends: s.see_all ? [{ label: 'See all', href: listHref(s.see_all) }] : undefined
			});
	}
	return rows;
}
