import type {
	DiscoverResponse,
	ForYouItem,
	RecommendationTitle,
	StremioContinueItem,
	UpNextMediaType
} from '#lib/api/discover.js';
import type { WatchNextItem } from '#lib/api/types.js';
import { discoverTile, stremioTile, watchNextTile } from '#lib/media/discover.js';

export type HideTarget =
	| { kind: 'for-you'; title: RecommendationTitle }
	| { kind: 'up-next'; media_type: UpNextMediaType; media_id: string };

// Recommendations are keyed by TMDB id, so only TMDB movies and shows can be hidden.
export function forYouTarget(
	i: Pick<ForYouItem, 'media_type' | 'provider' | 'provider_id'>
): HideTarget | null {
	const id = i.provider === 'tmdb' ? Number(i.provider_id) : NaN;
	if (!Number.isInteger(id) || (i.media_type !== 'movie' && i.media_type !== 'tv')) return null;
	return { kind: 'for-you', title: { media_type: i.media_type, tmdb_id: id } };
}

export function watchNextTarget(w: Pick<WatchNextItem, 'media_type' | 'media_id'>): HideTarget {
	return { kind: 'up-next', media_type: w.media_type, media_id: w.media_id };
}

// The backend tracks Stremio's Continue Watching by IMDb id.
export function stremioTarget(s: Pick<StremioContinueItem, 'identifiers'>): HideTarget | null {
	const imdb = s.identifiers?.imdb_id;
	return imdb ? { kind: 'up-next', media_type: 'stremio', media_id: imdb } : null;
}

/** What each home tile can be hidden as, keyed by the tile key homeRows() gives it. */
export function hideTargets(d: DiscoverResponse): Map<string, HideTarget> {
	const out = new Map<string, HideTarget>();
	for (const w of d.watch_next) out.set(watchNextTile(w).key, watchNextTarget(w));
	for (const s of d.stremio_continue) {
		const t = stremioTarget(s);
		if (t) out.set(stremioTile(s).key, t);
	}
	for (const i of d.for_you) {
		const t = forYouTarget(i);
		if (t) out.set(discoverTile(i).key, t);
	}
	return out;
}

export function hideLabel(t: HideTarget, title: string): string {
	return t.kind === 'for-you' ? `Not interested in ${title}` : `Remove ${title} from Up next`;
}

export function hiddenMessage(t: HideTarget, title: string): string {
	return t.kind === 'for-you'
		? `${title} won't be suggested again`
		: `${title} removed from Up next`;
}
