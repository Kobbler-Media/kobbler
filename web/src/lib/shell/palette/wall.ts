import type { SearchHit, WallEntry } from '#lib/api/search.js';
import { discoverHref } from '#lib/media/discover.js';
import { MEMBER, type Access } from './pages.js';
import { foldTitle, ownStatus, toItem, type ResultItem } from './results.js';
import { scopeDef, type HitType, type LibraryScope } from './scopes.js';

/** What is shown as posters. Seasons and episodes are found with them, and listed under them. */
const WALL_TYPES: HitType[] = ['movie', 'tv_show', 'book', 'series', 'person', 'author'];
const PART_TYPES: HitType[] = ['tv_season', 'tv_episode'];

export const WALL_SCOPES: LibraryScope[] = ['movies', 'tv', 'books', 'people'];
export const onWall = (scope: string): boolean =>
	scope === 'all' || WALL_SCOPES.some((s) => s === scope);

export interface Wall {
	titles: ResultItem[];
	parts: ResultItem[];
}

const KIND = { movie: 'Movie', tv: 'TV series', book: 'Book' } as const;
const FOUND: Record<string, HitType> = { movie: 'movie', tv: 'tv_show', book: 'book' };

/** A library row's type leads its key; a provider's title has its kind second. */
export function itemType(i: ResultItem): HitType {
	const [type, kind] = i.key.split(':');
	return type === 'find' ? FOUND[kind] : (type as HitType);
}

function known(item: Extract<WallEntry, { from: 'catalogue' }>['item']): ResultItem {
	const status = ownStatus(item.is_in_library, item.want_status);
	const by = item.media_type === 'book' ? item.authors?.join(', ') : item.year?.toString();
	return {
		key: `find:${item.media_type}:${item.provider}:${item.provider_id}`,
		kind: KIND[item.media_type],
		title: item.title,
		detail: by || item.year?.toString(),
		by,
		thumb: item.poster_url,
		href: discoverHref(item),
		status,
		want: status
			? undefined
			: {
					kind: item.media_type,
					provider: item.provider,
					id: item.provider_id,
					libraryId: item.library_id
				}
	};
}

export function wallOf(entries: WallEntry[], access: Access = MEMBER): Wall {
	const items = entries.map((e) => (e.from === 'library' ? toItem(e.hit, access) : known(e.item)));
	const shows = new Set(
		entries.flatMap((e) => (e.from === 'library' && e.hit.type === 'tv_show' ? [e.hit.id] : []))
	);
	// Every season and episode carries its show's name, so a show that is listed stands for them.
	const stands = (h: SearchHit) => 'show_id' in h && shows.has(h.show_id);
	const pick = (types: HitType[]) =>
		items.filter((i, n): i is ResultItem => {
			const e = entries[n];
			return !!i && types.includes(itemType(i)) && !(e.from === 'library' && stands(e.hit));
		});
	return { titles: pick(WALL_TYPES), parts: pick(PART_TYPES) };
}

export function within(wall: Wall, scope: 'all' | LibraryScope): Wall {
	if (scope === 'all') return wall;
	const types = scopeDef(scope).types ?? [];
	const keep = (items: ResultItem[]) => items.filter((i) => types.includes(itemType(i)));
	return { titles: keep(wall.titles), parts: keep(wall.parts) };
}

const names = (i: ResultItem) => [
	i.href,
	i.key,
	`${itemType(i)}|${foldTitle(i.title)}|${i.by ?? ''}`
];

/** What a provider found that the wall doesn't already show. */
export function beyond(wall: Wall, found: ResultItem[]): ResultItem[] {
	const shown = new Set(wall.titles.flatMap(names));
	return found.filter((i) => !names(i).some((n) => shown.has(n)));
}

/** A title without art takes the provider's: filling a poster in moves nothing. */
export function withArt(wall: Wall, found: ResultItem[]): Wall {
	const art = new Map(found.filter((i) => i.thumb).map((i) => [i.key, i.thumb]));
	return {
		...wall,
		titles: wall.titles.map((i) =>
			i.thumb || !art.has(i.key) ? i : { ...i, thumb: art.get(i.key) }
		)
	};
}
