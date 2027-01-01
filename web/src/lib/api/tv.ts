// Library Search and Download · Video Metadata Providers · TV Shows · TV Show Ratings · Season CRUD · Episode Create/Delete · Episode Still Image
// Ported from the old web's src/lib/api/client.ts.

import type { TitleNarrowing } from './search.js';
import { ApiError, apiFetch, buildQueryString, dedup, request } from './client.js';
import type {
	BulkEpisodeAction,
	BulkEpisodeResult,
	LibrarySearchResponse,
	ListFacets,
	NextEpisodeInfo,
	PaginatedResponse,
	SkipSegment,
	SkipSegmentEdit,
	TvEpisode,
	TvEpisodeFile,
	TvSearchResult,
	TvSeason,
	TvShow,
	TvWatchState
} from './types.js';
import { playbackClient } from './playback-identity.js';
import type { StreamResolveParams } from './stream.js';

async function postImage(path: string, file: File): Promise<void> {
	const response = await apiFetch(path, { method: 'POST', credentials: 'include', body: file });
	if (!response.ok) {
		const text = await response.text().catch(() => 'Upload failed');
		throw new ApiError(response.status, text);
	}
}

export async function deleteEpisodeFile(episodeId: string, fileId: string): Promise<void> {
	await request(`/api/v1/admin/tv/episodes/${episodeId}/files/${fileId}`, {
		method: 'DELETE'
	});
}

/** Replaces each type in `edit.types` with the spans given for it; none marks that type as nothing to skip. */
export async function setEpisodeFileSkipSegments(
	fileId: string,
	edit: SkipSegmentEdit
): Promise<{ segments: SkipSegment[] }> {
	return request(`/api/v1/admin/tv/episodes/files/${fileId}/skip-segments`, {
		method: 'PUT',
		body: JSON.stringify(edit)
	});
}

export async function moveEpisodeFile(
	episodeId: string,
	fileId: string,
	targetEpisodeId: string
): Promise<void> {
	await request(`/api/v1/admin/tv/episodes/${episodeId}/files/${fileId}/move`, {
		method: 'POST',
		body: JSON.stringify({ target_episode_id: targetEpisodeId })
	});
}

/** null after the last episode (204). */
export async function getNextEpisode(episodeId: string): Promise<NextEpisodeInfo | null> {
	return (
		(await request<NextEpisodeInfo | undefined>(`/api/v1/admin/tv/episodes/${episodeId}/next`)) ??
		null
	);
}

// Search Status

export async function searchTvShows(
	query: string,
	options?: { provider?: string } & TitleNarrowing
): Promise<TvSearchResult[]> {
	const params: Record<string, string | undefined> = { q: query, ...options };
	const resp = await request<{ results: TvSearchResult[] }>(
		`/api/v1/admin/video-metadata/search/tv${buildQueryString(params)}`
	);
	return resp.results;
}

export interface ShowListFilters {
	is_in_library?: boolean;
	wanted?: boolean;
	genre?: string;
	status?: string;
	search?: string;
}

export interface ShowListOptions extends ShowListFilters {
	cursor?: string;
	direction?: string;
	around?: string;
	around_before?: number;
	sort?: string;
	limit?: number;
}

export async function getTvShows(
	options: ShowListOptions = {}
): Promise<PaginatedResponse<TvShow>> {
	return request(`/api/v1/admin/tv/shows${buildQueryString({ ...options })}`);
}

export async function getTvShow(id: string): Promise<TvShow> {
	return request(`/api/v1/admin/tv/shows/${id}`);
}

export async function createTvShow(data: {
	title: string;
	year?: number | null;
	description?: string | null;
	poster_url?: string | null;
	backdrop_url?: string | null;
	identifiers?: Record<string, unknown>;
	genres?: string[];
	network?: string | null;
	media_root_id?: string | null;
}): Promise<{ id: string }> {
	return request('/api/v1/admin/tv/shows', {
		method: 'POST',
		body: JSON.stringify(data)
	});
}

export async function updateTvShow(id: string, data: Record<string, unknown>): Promise<void> {
	return request(`/api/v1/admin/tv/shows/${id}`, {
		method: 'PATCH',
		body: JSON.stringify(data)
	});
}

export async function deleteTvShow(id: string): Promise<void> {
	return request(`/api/v1/admin/tv/shows/${id}`, { method: 'DELETE' });
}

export async function setTvShowAutoWant(id: string, autoWantMode: string): Promise<void> {
	return request(`/api/v1/admin/tv/shows/${id}/auto-want`, {
		method: 'POST',
		body: JSON.stringify({ auto_want_mode: autoWantMode })
	});
}

export type WatchlistMediaType = 'show' | 'movie';

export interface WatchlistEntry {
	media_type: WatchlistMediaType;
	media_id: string;
	title: string;
	subtitle: string | null;
	image_url: string | null;
	link: string;
	added_at: string;
}

export async function listWatchlist(): Promise<WatchlistEntry[]> {
	return request('/api/v1/admin/watchlist');
}

export async function addToWatchlist(
	mediaType: WatchlistMediaType,
	mediaId: string
): Promise<void> {
	return request('/api/v1/admin/watchlist', {
		method: 'POST',
		body: JSON.stringify({ media_type: mediaType, media_id: mediaId })
	});
}

export type DiscoverWatchlistParams = NonNullable<StreamResolveParams['auto_create']> & {
	media_type: string;
	provider: string;
	provider_id: string;
};

export async function addDiscoverToWatchlist(
	params: DiscoverWatchlistParams
): Promise<{ media_type: WatchlistMediaType; media_id: string }> {
	return request('/api/v1/admin/discover/watchlist', {
		method: 'POST',
		body: JSON.stringify(params)
	});
}

export interface AddedTitle {
	media_type: WatchlistMediaType | 'book';
	media_id: string;
	seasons: {
		season_id: string;
		season_number: number;
		episodes: { episode_id: string; episode_number: number }[];
	}[];
}

export async function addDiscoverTitle(
	params: DiscoverWatchlistParams & {
		/** Seasons whose episodes have to exist once this answers. */
		seasons: number[];
		authors?: string[];
		publisher?: string;
		page_count?: number;
	}
): Promise<AddedTitle> {
	return request('/api/v1/admin/discover/add', {
		method: 'POST',
		body: JSON.stringify(params)
	});
}

export async function removeFromWatchlist(
	mediaType: WatchlistMediaType,
	mediaId: string
): Promise<void> {
	return request(`/api/v1/admin/watchlist/${mediaType}/${mediaId}`, { method: 'DELETE' });
}

export async function refreshTvShowMetadata(id: string): Promise<void> {
	return request(`/api/v1/admin/tv/shows/${id}/refresh-metadata`, { method: 'POST' });
}

export async function bulkUpdateTvShows(
	showIds: string[],
	updates: { auto_want_mode?: string; quality_profile_id?: string | null }
): Promise<void> {
	return request('/api/v1/admin/tv/shows/bulk', {
		method: 'POST',
		body: JSON.stringify({
			show_ids: showIds,
			...updates
		})
	});
}

export async function wantAllMissing(showId: string): Promise<void> {
	return request(`/api/v1/admin/tv/shows/${showId}/want-all-missing`, { method: 'POST' });
}

export interface UnwantResult {
	unwanted_count: number;
	/** True when a refilling auto-want mode had to be turned off to make it stick. */
	auto_want_disabled: boolean;
}

export async function unwantAll(showId: string): Promise<UnwantResult> {
	return request(`/api/v1/admin/tv/shows/${showId}/want-all-missing`, { method: 'DELETE' });
}

export async function runMediaAnalyzeShow(
	showId: string,
	force = false
): Promise<{ enqueued: number; run_ids: string[] }> {
	const q = force ? '?force=true' : '';
	return request(`/api/v1/admin/tv/shows/${showId}/media-analyze${q}`, { method: 'POST' });
}

export async function runMediaAnalyzeSeason(
	seasonId: string,
	force = false
): Promise<{ enqueued: number; run_ids: string[] }> {
	const q = force ? '?force=true' : '';
	return request(`/api/v1/admin/tv/seasons/${seasonId}/media-analyze${q}`, { method: 'POST' });
}

export async function runMediaAnalyzeMovie(
	movieId: string,
	force = false
): Promise<{ enqueued: number; run_ids: string[] }> {
	const q = force ? '?force=true' : '';
	return request(`/api/v1/admin/movies/${movieId}/media-analyze${q}`, { method: 'POST' });
}

export async function getSeason(id: string): Promise<TvSeason> {
	return request(`/api/v1/admin/tv/seasons/${id}`);
}

export async function wantSeason(id: string): Promise<void> {
	return request(`/api/v1/admin/tv/seasons/${id}/want`, { method: 'POST' });
}

export async function unwantSeason(id: string): Promise<UnwantResult> {
	return request(`/api/v1/admin/tv/seasons/${id}/want`, { method: 'DELETE' });
}

export async function setSeasonAutoWant(seasonId: string, mode: string): Promise<void> {
	return request(`/api/v1/admin/tv/seasons/${seasonId}/auto-want`, {
		method: 'POST',
		body: JSON.stringify({ auto_want_mode: mode })
	});
}

export async function getEpisode(id: string): Promise<TvEpisode> {
	return request(`/api/v1/admin/tv/episodes/${id}`);
}

export interface EpisodeCastMember {
	person_id: string;
	name: string;
	character: string | null;
	image_url: string | null;
	cast_order: number | null;
}

export interface EpisodeCrewMember {
	person_id: string;
	name: string;
	department: string | null;
	job: string | null;
	image_url: string | null;
}

export interface EpisodeCastResponse {
	episode_id: string;
	show_id: string;
	show_title: string;
	season_identifier: string;
	episode_identifier: string;
	episode_title: string | null;
	/** 'unavailable' means the guest list is unknown, not that there were no guests. */
	guest_source: 'cache' | 'provider' | 'unavailable';
	series_regulars: EpisodeCastMember[];
	guest_stars: EpisodeCastMember[];
	crew: EpisodeCrewMember[];
}

export async function getEpisodeCast(episodeId: string): Promise<EpisodeCastResponse> {
	return dedup(`episodeCast:${episodeId}`, () =>
		request(`/api/v1/admin/tv/episodes/${episodeId}/cast`)
	);
}

export async function wantEpisode(id: string): Promise<void> {
	return request(`/api/v1/admin/tv/episodes/${id}/want`, { method: 'POST' });
}

export async function unwantEpisode(id: string): Promise<void> {
	return request(`/api/v1/admin/tv/episodes/${id}/want`, { method: 'DELETE' });
}

export async function searchEpisodeReleases(
	episodeId: string,
	query?: string,
	scope?: string
): Promise<LibrarySearchResponse> {
	const search = new URLSearchParams();
	if (query) search.set('q', query);
	if (scope) search.set('scope', scope);
	const params = search.toString() ? `?${search.toString()}` : '';
	return request(`/api/v1/admin/tv/episodes/${episodeId}/releases${params}`);
}

export async function queueEpisodeRelease(
	episodeId: string,
	release: Record<string, unknown>,
	source: string
): Promise<void> {
	return request(`/api/v1/admin/tv/episodes/${episodeId}/queue`, {
		method: 'POST',
		body: JSON.stringify({ release, source })
	});
}

export async function updateEpisode(id: string, data: Record<string, unknown>): Promise<void> {
	return request(`/api/v1/admin/tv/episodes/${id}`, {
		method: 'PATCH',
		body: JSON.stringify(data)
	});
}

export async function getEpisodeFiles(episodeId: string): Promise<TvEpisodeFile[]> {
	return dedup(`episodeFiles:${episodeId}`, () =>
		request(`/api/v1/admin/tv/episodes/${episodeId}/files`)
	);
}

export async function getEpisodeWatchState(episodeId: string): Promise<TvWatchState | null> {
	return dedup(`episodeWatchState:${episodeId}`, () =>
		request(`/api/v1/admin/tv/episodes/${episodeId}/watch-state`)
	);
}

export async function updateEpisodeWatchState(
	episodeId: string,
	data: {
		/** Absent keeps what is stored. */
		watched?: boolean;
		watched_at?: string | null;
		position_seconds?: number | null;
		/** Absent keeps what is stored; null clears it. */
		rating?: number | null;
	}
): Promise<{ id: string }> {
	return request(`/api/v1/admin/tv/episodes/${episodeId}/watch-state`, {
		method: 'PUT',
		body: JSON.stringify(data)
	});
}

export async function bulkUpdateShowWatchState(
	showId: string,
	watched: boolean
): Promise<{ updated_count: number }> {
	return request(`/api/v1/admin/tv/shows/${showId}/watch-state`, {
		method: 'PUT',
		body: JSON.stringify({ watched })
	});
}

export async function bulkUpdateSeasonWatchState(
	seasonId: string,
	watched: boolean
): Promise<{ updated_count: number }> {
	return request(`/api/v1/admin/tv/seasons/${seasonId}/watch-state`, {
		method: 'PUT',
		body: JSON.stringify({ watched })
	});
}

export async function updateEpisodePosition(
	episodeId: string,
	positionSeconds: number
): Promise<{ id: string; watched: boolean | null }> {
	return request(`/api/v1/admin/tv/episodes/${episodeId}/watch-state/position`, {
		method: 'PATCH',
		body: JSON.stringify({ position_seconds: positionSeconds, ...playbackClient() })
	});
}

// TV Show Ratings

export async function getTvShowRating(id: string): Promise<{ rating: number | null }> {
	return dedup(`tvShowRating:${id}`, () => request(`/api/v1/admin/tv/shows/${id}/rating`));
}

export async function updateTvShowRating(id: string, rating: number): Promise<{ id: string }> {
	return request(`/api/v1/admin/tv/shows/${id}/rating`, {
		method: 'PUT',
		body: JSON.stringify({ rating })
	});
}

export async function deleteTvShowRating(id: string): Promise<void> {
	return request(`/api/v1/admin/tv/shows/${id}/rating`, {
		method: 'DELETE'
	});
}

export async function uploadTvShowPoster(id: string, file: File): Promise<void> {
	await postImage(`/api/v1/admin/tv/shows/${id}/poster`, file);
}

export async function uploadTvShowBackdrop(id: string, file: File): Promise<void> {
	await postImage(`/api/v1/admin/tv/shows/${id}/backdrop`, file);
}

export async function uploadTvShowLogo(id: string, file: File): Promise<void> {
	await postImage(`/api/v1/admin/tv/shows/${id}/logo`, file);
}

/** The genres in a list, with how many of its shows have each. */
export async function getTvShowFacets(filters: ShowListFilters): Promise<ListFacets> {
	return request(`/api/v1/admin/tv/shows/facets${buildQueryString({ ...filters })}`);
}

export async function getTvShowFirstByLetter(
	letter: string,
	filters: ShowListFilters = {}
): Promise<{ id: string; title: string } | null> {
	try {
		return await request(
			`/api/v1/admin/tv/shows/first-by-letter${buildQueryString({ letter, ...filters })}`
		);
	} catch (e) {
		if (e instanceof ApiError && e.status === 404) return null;
		throw e;
	}
}

export async function getTvShowAvailableLetters(filters: ShowListFilters = {}): Promise<string[]> {
	const resp = await request<{ letters: string[] }>(
		`/api/v1/admin/tv/shows/available-letters${buildQueryString({ ...filters })}`
	);
	return resp.letters;
}

export interface GenreCount {
	name: string;
	count: number;
	backdrop_url: string | null;
}

export async function getTvShowGenres(): Promise<GenreCount[]> {
	const resp = await request<{ genres: GenreCount[] }>('/api/v1/admin/tv/shows/genres');
	return resp.genres;
}

// Season CRUD

export async function createSeason(
	showId: string,
	data: {
		season_identifier: string;
		season_sort_order: number;
		title?: string;
		description?: string;
		air_date?: string;
		episode_count?: number;
		is_special?: boolean;
	}
): Promise<{ id: string }> {
	return request(`/api/v1/admin/tv/shows/${showId}/seasons`, {
		method: 'POST',
		body: JSON.stringify(data)
	});
}

export async function updateSeason(id: string, data: Record<string, unknown>): Promise<void> {
	return request(`/api/v1/admin/tv/seasons/${id}`, {
		method: 'PATCH',
		body: JSON.stringify(data)
	});
}

export async function deleteSeason(id: string): Promise<void> {
	return request(`/api/v1/admin/tv/seasons/${id}`, { method: 'DELETE' });
}

export async function uploadSeasonPoster(id: string, file: File): Promise<void> {
	await postImage(`/api/v1/admin/tv/seasons/${id}/poster`, file);
}

// Episode Create/Delete

export async function createEpisode(
	seasonId: string,
	data: {
		episode_identifier: string;
		episode_sort_order: number;
		title?: string;
		description?: string;
		air_date?: string;
		runtime?: number;
	}
): Promise<{ id: string }> {
	return request(`/api/v1/admin/tv/seasons/${seasonId}/episodes`, {
		method: 'POST',
		body: JSON.stringify(data)
	});
}

export async function deleteEpisode(id: string): Promise<void> {
	return request(`/api/v1/admin/tv/episodes/${id}`, { method: 'DELETE' });
}

/**
 * Apply one action to many episodes at once. Episode IDs may span seasons and
 * shows. IDs that no longer exist are skipped rather than failing the batch.
 */

export async function bulkEpisodeAction(
	episodeIds: string[],
	action: BulkEpisodeAction
): Promise<BulkEpisodeResult> {
	return request('/api/v1/admin/tv/episodes/bulk', {
		method: 'POST',
		body: JSON.stringify({ episode_ids: episodeIds, action })
	});
}

// People CRUD

export async function uploadEpisodeStill(id: string, file: File): Promise<void> {
	await postImage(`/api/v1/admin/tv/episodes/${id}/still`, file);
}

// Filesystem Browsing
