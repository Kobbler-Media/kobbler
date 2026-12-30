// Discover (trending/popular content) · Stremio API Keys
// Ported from the old web's src/lib/api/client.ts.

import { buildQueryString, request } from './client.js';
import type {
	PaginatedResponse,
	ReadNextItem,
	RecentBook,
	RecentItem,
	RecentTvEntry,
	WatchNextItem
} from './types.js';

export interface DiscoverItem {
	provider: string;
	provider_id: string;
	media_type: 'movie' | 'tv' | 'book';
	title: string;
	year?: number | null;
	/** `YYYY-MM-DD`, on New Releases and the lists behind "See all" only. */
	release_date?: string | null;
	description?: string | null;
	poster_url?: string | null;
	backdrop_url?: string | null;
	genres?: string[];
	rating?: number | null;
	rating_count?: number | null;
	authors?: string[];
	identifiers?: Record<string, string>;
	// Library merge fields
	library_id?: string | null;
	want_status?: string | null;
	is_in_library?: boolean | null;
}

export type DiscoverListName = 'new' | 'popular' | 'trending';

export interface DiscoverSection {
	title: string;
	section_key: string;
	sort_order: number;
	/** The whole list this row is the start of, and what narrows it to the row. */
	see_all?: { list: DiscoverListName; type?: 'movie' | 'tv'; service?: number } | null;
	items: DiscoverItem[];
}

export interface ForYouSeed {
	media_type: 'movie' | 'tv';
	tmdb_id: number | null;
	title: string;
}

export interface ForYouItem extends DiscoverItem {
	/** Watched titles that led here, strongest first. */
	because: string[];
	/** The same seeds as `because`, in the same order. */
	because_items: ForYouSeed[];
}

export interface StremioContinueItem extends DiscoverItem {
	identifiers: { imdb_id: string };
	/** `S01E05 - Name`, with `New · ` before an episode that came out since. */
	subtitle: string | null;
	progress_percent: number | null;
}

export interface DiscoverResponse {
	watch_next: WatchNextItem[];
	recently_added: RecentItem[];
	stremio_continue: StremioContinueItem[];
	for_you: ForYouItem[];
	sections: DiscoverSection[];
	read_next: ReadNextItem[];
	next_in_series: NextInSeries[];
	recent_ebooks: RecentBook[];
	recent_audiobooks: RecentBook[];
	recent_sports: RecentTvEntry[];
}

export interface NextInSeries {
	media_type: ReadNextItem['media_type'];
	id: string;
	title: string;
	series_name: string;
	series_index: number;
	cover_url: string | null;
}

export interface StremioAccount {
	email: string;
	last_synced_at: string | null;
	last_error: string | null;
	item_count: number;
}

export async function getStremioAccount(): Promise<{ account: StremioAccount | null }> {
	return request('/api/v1/admin/stremio/account');
}

export async function linkStremioAccount(
	email: string,
	password: string
): Promise<{ account: StremioAccount | null }> {
	return request('/api/v1/admin/stremio/account', {
		method: 'PUT',
		body: JSON.stringify({ email, password })
	});
}

export async function unlinkStremioAccount(): Promise<void> {
	return request('/api/v1/admin/stremio/account', { method: 'DELETE' });
}

export async function syncStremioAccount(): Promise<void> {
	return request('/api/v1/admin/stremio/account/sync', { method: 'POST' });
}

export interface StremioHistoryItem {
	stremio_id: string;
	media_type: 'movie' | 'tv';
	provider: string;
	provider_id: string;
	title: string;
	year?: number | null;
	poster_url?: string | null;
	progress: string;
	last_watched: string;
	imported: boolean;
	import_error?: string | null;
}

export async function getStremioHistory(): Promise<{
	linked: boolean;
	/** Null when the profile doesn't read the household account. */
	household_is_mine: boolean | null;
	items: StremioHistoryItem[];
}> {
	return request('/api/v1/admin/stremio/history');
}

export async function setStremioHouseholdIsMine(mine: boolean): Promise<void> {
	return request('/api/v1/admin/stremio/history/household', {
		method: 'PUT',
		body: JSON.stringify({ mine })
	});
}

export async function importStremioHistory(stremioIds: string[]): Promise<{ selected: number }> {
	return request('/api/v1/admin/stremio/history/imports', {
		method: 'PUT',
		body: JSON.stringify({ stremio_ids: stremioIds })
	});
}

export async function stopStremioImport(stremioId: string): Promise<void> {
	return request(`/api/v1/admin/stremio/history/imports/${encodeURIComponent(stremioId)}`, {
		method: 'DELETE'
	});
}

export interface WatchProviderInfo {
	provider_id: number;
	provider_name: string;
	logo_url?: string | null;
}

export interface DiscoverDetailResponse {
	media_type: string;
	provider: string;
	details: Record<string, unknown>;
	library_id?: string | null;
	want_status?: string | null;
	is_in_library?: boolean | null;
}

export async function getDiscoverLists(): Promise<DiscoverResponse> {
	return request('/api/v1/admin/discover');
}

export interface DiscoverListParams {
	type?: string;
	sort?: string;
	days?: string;
	min_score?: string;
	min_votes?: string;
	genre?: string;
	service?: string;
	cursor?: string;
	limit?: number;
}

export async function getNewReleases(
	params: DiscoverListParams
): Promise<PaginatedResponse<DiscoverItem>> {
	return request(`/api/v1/admin/discover/new${buildQueryString({ ...params })}`);
}

export async function getPopular(
	params: DiscoverListParams
): Promise<PaginatedResponse<DiscoverItem>> {
	return request(`/api/v1/admin/discover/popular${buildQueryString({ ...params })}`);
}

export async function getTrending(
	params: DiscoverListParams
): Promise<PaginatedResponse<DiscoverItem>> {
	return request(`/api/v1/admin/discover/trending${buildQueryString({ ...params })}`);
}

export interface DiscoverListFilters {
	genres: string[];
	services: { id: number; name: string }[];
}

export async function getDiscoverListFilters(): Promise<DiscoverListFilters> {
	return request('/api/v1/admin/discover/new/filters');
}

export interface RecommendationTitle {
	media_type: 'movie' | 'tv';
	tmdb_id: number;
}

export async function dismissForYou(title: RecommendationTitle): Promise<void> {
	return request('/api/v1/admin/discover/for-you/dismiss', {
		method: 'POST',
		body: JSON.stringify(title)
	});
}

export async function undismissForYou(title: RecommendationTitle): Promise<void> {
	return request('/api/v1/admin/discover/for-you/dismiss', {
		method: 'DELETE',
		body: JSON.stringify(title)
	});
}

export interface UpcomingItem {
	media_type: 'movie' | 'tv' | 'sport';
	/** The episode or event, the film itself otherwise. */
	id: string;
	show_id: string | null;
	title: string;
	subtitle: string | null;
	image_url: string | null;
	backdrop_url: string | null;
	logo_url: string | null;
	date: string;
	link: string;
	reason: 'watchlist' | 'watching';
}

/** What will join Up next when it comes out. */
export async function getUpcoming(): Promise<UpcomingItem[]> {
	return (await request<{ items: UpcomingItem[] }>('/api/v1/admin/up-next/upcoming')).items;
}

export async function dismissUpNext(
	mediaType: WatchNextItem['media_type'] | 'stremio',
	mediaId: string
): Promise<void> {
	return request('/api/v1/admin/up-next/dismiss', {
		method: 'POST',
		body: JSON.stringify({ media_type: mediaType, media_id: mediaId })
	});
}

export type WatchHistorySource = 'local' | 'stremio';

export interface WatchHistoryItem {
	media_type: 'movie' | 'tv';
	tmdb_id: number | null;
	movie_id?: string | null;
	show_id?: string | null;
	title: string;
	year: number | null;
	poster_url: string | null;
	last_watched_at: string | null;
	sources: WatchHistorySource[];
	excluded: boolean;
}

export async function getWatchHistory(params: {
	source?: WatchHistorySource;
	search?: string;
	limit?: number;
	offset?: number;
}): Promise<{ items: WatchHistoryItem[]; total: number }> {
	const qs = new URLSearchParams();
	if (params.source) qs.set('source', params.source);
	if (params.search) qs.set('search', params.search);
	if (params.limit != null) qs.set('limit', String(params.limit));
	if (params.offset != null) qs.set('offset', String(params.offset));
	return request(`/api/v1/admin/watch-history?${qs}`);
}

export async function setWatchHistoryExcluded(
	items: RecommendationTitle[],
	excluded: boolean
): Promise<void> {
	return request('/api/v1/admin/watch-history/exclude', {
		method: 'POST',
		body: JSON.stringify({ items, excluded })
	});
}

export async function removeWatchHistory(items: RecommendationTitle[]): Promise<void> {
	return request('/api/v1/admin/watch-history/remove', {
		method: 'POST',
		body: JSON.stringify({ items })
	});
}

export async function getDiscoverWatchProviders(
	region?: string
): Promise<{ providers: WatchProviderInfo[]; region: string }> {
	const params = new URLSearchParams();
	if (region) params.set('region', region);
	return request(`/api/v1/admin/discover/watch-providers?${params}`);
}

export async function getDiscoverDetail(
	mediaType: string,
	provider: string,
	providerId: string
): Promise<DiscoverDetailResponse> {
	return request(
		`/api/v1/admin/discover/${encodeURIComponent(mediaType)}/${encodeURIComponent(provider)}/${encodeURIComponent(providerId)}`
	);
}

export interface DiscoverEpisode {
	episode_number: number;
	title: string | null;
	air_date: string | null;
	description: string | null;
	still_url: string | null;
	runtime: number | null;
}

export interface DiscoverSeasonDetail {
	provider: string;
	show_id: string;
	season_number: number;
	title: string | null;
	air_date: string | null;
	description: string | null;
	poster_url: string | null;
	episodes: DiscoverEpisode[];
}

export async function getDiscoverSeason(
	provider: string,
	providerId: string,
	seasonNumber: number
): Promise<DiscoverSeasonDetail> {
	return request(
		`/api/v1/admin/discover/tv/${encodeURIComponent(provider)}/${encodeURIComponent(providerId)}/season/${seasonNumber}`
	);
}

export interface WantDiscoverEpisodeParams {
	provider: string;
	provider_id: string;
	season_number: number;
	episode_number: number;
	title: string;
	year?: number;
	identifiers?: Record<string, string>;
	description?: string;
	poster_url?: string;
	backdrop_url?: string;
	genres?: string[];
	rating?: number;
	rating_count?: number;
	runtime?: number;
	network?: string;
}

export interface WantDiscoverEpisodeResponse {
	show_id: string;
	season_id: string;
	episode_id: string;
}

export async function wantDiscoverEpisode(
	params: WantDiscoverEpisodeParams
): Promise<WantDiscoverEpisodeResponse> {
	return request('/api/v1/admin/discover/want-episode', {
		method: 'POST',
		body: JSON.stringify(params)
	});
}

export type WantDiscoverSeasonParams = Omit<WantDiscoverEpisodeParams, 'episode_number'>;

export interface WantDiscoverSeasonEpisode {
	episode_id: string;
	episode_number: number;
	title: string | null;
}

export interface WantDiscoverSeasonResponse {
	show_id: string;
	season_id: string;
	season_number: number;
	total_episodes: number;
	already_have: number;
	already_wanted: number;
	newly_wanted: number;
	newly_wanted_episodes: WantDiscoverSeasonEpisode[];
	/** False when everything was already present or already wanted, so nothing was re-queued. */
	queued: boolean;
}

export async function wantDiscoverSeason(
	params: WantDiscoverSeasonParams
): Promise<WantDiscoverSeasonResponse> {
	return request('/api/v1/admin/discover/want-season', {
		method: 'POST',
		body: JSON.stringify(params)
	});
}

export async function refreshDiscover(): Promise<void> {
	return request('/api/v1/admin/discover/refresh', { method: 'POST' });
}

// IPTV

export interface StremioApiKey {
	id: string;
	api_key: string;
	name: string;
	created_at: string;
}

export async function getStremioKeys(): Promise<{ keys: StremioApiKey[] }> {
	return request('/api/v1/admin/settings/stremio-keys');
}

export async function createStremioKey(name: string): Promise<StremioApiKey> {
	return request('/api/v1/admin/settings/stremio-keys', {
		method: 'POST',
		body: JSON.stringify({ name })
	});
}

export async function deleteStremioKey(id: string): Promise<void> {
	return request(`/api/v1/admin/settings/stremio-keys/${id}`, { method: 'DELETE' });
}

// Chat turn logs (admin viewer for the chatbot loop)
