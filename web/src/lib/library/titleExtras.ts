import { getTitleExtras, type DiscoverItem, type TitleExtras } from '#lib/api/discover.js';
import { discoverTile } from '#lib/media/discover.js';
import type { Tile } from '#lib/media/tile.js';

/** Related titles, the film series, a trailer and scores. The page is whole without them. */
export async function loadTitleExtras(
	kind: 'movie' | 'tv',
	tmdbId: unknown
): Promise<TitleExtras | null> {
	return typeof tmdbId === 'string' && tmdbId
		? getTitleExtras(kind, tmdbId).catch(() => null)
		: null;
}

/** In a series the year tells the films apart; a release day would leave it out. */
const yearTile = (i: DiscoverItem): Tile => ({ ...discoverTile(i), meta: i.year?.toString() });

export function extraRails(x: TitleExtras | null): { title: string; tiles: Tile[] }[] {
	if (!x) return [];
	return [
		{ title: x.collection?.name ?? '', tiles: (x.collection?.items ?? []).map(yearTile) },
		{ title: 'More like this', tiles: x.related.map(yearTile) }
	].filter((r) => r.tiles.length);
}
