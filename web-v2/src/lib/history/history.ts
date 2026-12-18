import type {
	RecommendationTitle,
	StremioHistoryItem,
	WatchHistoryItem,
	WatchHistorySource
} from '#lib/api/discover.js';
import { joinMeta } from '#lib/media/format.js';
import { ago } from '#lib/manage/time.js';
import { route } from '#lib/shell/link.js';

export const PAGE = 60;

export const SOURCES: { id: '' | WatchHistorySource; label: string }[] = [
	{ id: '', label: 'Everything' },
	{ id: 'local', label: 'Watched here' },
	{ id: 'stremio', label: 'From Stremio' }
];

const SOURCE_LABEL: Record<WatchHistorySource, string> = {
	local: 'Watched here',
	stremio: 'Stremio'
};
const KIND = { movie: 'Movie', tv: 'Series' } as const;

export const keyOf = (i: Pick<WatchHistoryItem, 'media_type' | 'tmdb_id' | 'title'>) =>
	`${i.media_type}:${i.tmdb_id ?? i.title}`;

/** Only titles with a TMDB id can be hidden or removed; the API addresses them by it. */
export const selectable = (i: Pick<WatchHistoryItem, 'tmdb_id'>) => i.tmdb_id != null;

export function historyHref(i: WatchHistoryItem): string | null {
	if (i.movie_id) return route('/movies/[id]', { id: i.movie_id });
	if (i.show_id) return route('/tv/[id]', { id: i.show_id });
	if (i.tmdb_id != null)
		return route('/discover/[mediaType]/[provider]/[providerId]', {
			mediaType: i.media_type,
			provider: 'tmdb',
			providerId: String(i.tmdb_id)
		});
	return null;
}

export function historyMeta(i: WatchHistoryItem, now = Date.now()): string {
	return joinMeta(
		i.year,
		KIND[i.media_type],
		i.sources.map((s) => SOURCE_LABEL[s]).join(' and '),
		ago(i.last_watched_at, now)
	);
}

export function titlesOf(items: WatchHistoryItem[]): RecommendationTitle[] {
	return items.flatMap((i) =>
		i.tmdb_id == null ? [] : [{ media_type: i.media_type, tmdb_id: i.tmdb_id }]
	);
}

/** The one toggle the selection bar offers: hide, unless every picked title is hidden already. */
export function excludeNext(chosen: Pick<WatchHistoryItem, 'excluded'>[]): boolean {
	return !(chosen.length > 0 && chosen.every((i) => i.excluded));
}

export const titles = (n: number) => `${n} ${n === 1 ? 'title' : 'titles'}`;

export type StremioFilter = 'new' | 'imported' | 'all';

export const STREMIO_FILTERS: { id: StremioFilter; label: string }[] = [
	{ id: 'new', label: 'Not brought in' },
	{ id: 'imported', label: 'Following' },
	{ id: 'all', label: 'Everything' }
];

export function stremioVisible(
	items: StremioHistoryItem[],
	filter: StremioFilter,
	q: string
): StremioHistoryItem[] {
	const needle = q.trim().toLowerCase();
	return items.filter(
		(i) =>
			(filter === 'all' || (filter === 'imported') === i.imported) &&
			(!needle || i.title.toLowerCase().includes(needle))
	);
}

export function stremioMeta(i: StremioHistoryItem, now = Date.now()): string {
	return joinMeta(i.year, KIND[i.media_type], i.progress, ago(i.last_watched, now));
}
