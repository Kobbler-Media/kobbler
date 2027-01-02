// Unified Search (Command Palette) - Federated Search
// Ported from the old web's src/lib/api/client.ts.

import { buildQueryString, request } from './client.js';
import type { DiscoverItem } from './discover.js';
import type { MediaScope } from './types.js';
import type { TranscriptSearchResult } from './audiobooks.js';

export interface SearchBookDocument {
	id: string;
	title: string;
	authors: string[];
	series_name: string | null;
	series_index: number | null;
	cover_url: string | null;
	is_in_library: boolean;
	want_status: string;
	ingest_status: string | null;
	has_audiobook: boolean;
	has_ebook: boolean;
	narrator: string | null;
}

export interface SearchAuthorDocument {
	id: string;
	name: string;
	image_url: string | null;
	book_count: number;
}

export interface SearchSeriesDocument {
	id: string;
	name: string;
	book_count: number;
}

export interface SearchGenreDocument {
	id: string;
	name: string;
	book_count: number;
}

export interface SearchPageDocument {
	id: string;
	label: string;
	path: string;
	aliases: string[];
	icon: string;
}

export interface SearchCommandDocument {
	id: string;
	label: string;
	action: string;
	aliases: string[];
	icon: string;
}

export interface SearchMovieDocument {
	id: string;
	title: string;
	year: number | null;
	directors: string[];
	genres: string[];
	poster_url: string | null;
	is_in_library: boolean;
	want_status: string;
	first_letter: string;
}

export interface SearchTvShowDocument {
	id: string;
	title: string;
	year: number | null;
	genres: string[];
	poster_url: string | null;
	status: string | null;
	network: string | null;
	first_letter: string;
}

export interface SearchTvSeasonDocument {
	id: string;
	show_id: string;
	show_title: string;
	display_title: string;
	season_title: string | null;
	season_identifier: string;
	season_code: string;
	poster_url: string | null;
	episode_count: number;
	is_special: boolean;
}

export interface SearchTvEpisodeDocument {
	id: string;
	show_id: string;
	season_id: string;
	show_title: string;
	display_title: string;
	episode_title: string | null;
	episode_code: string;
	still_url: string | null;
	is_in_library: boolean;
	want_status: string;
}

export interface SearchPersonDocument {
	id: string;
	name: string;
	sort_name: string | null;
	image_url: string | null;
	bio: string | null;
	movie_count: number;
	tv_show_count: number;
}

export interface SearchIptvChannelDocument {
	id: string;
	name: string;
	category: string | null;
	icon_url: string | null;
	group_name: string | null;
	source_count: number;
}

export interface SearchIptvEpgDocument {
	id: string;
	channel_id: string;
	channel_name: string;
	title: string;
	description: string | null;
	categories: string[];
	start_time: number;
	stop_time: number;
	start_time_iso: string;
	stop_time_iso: string;
	channel_icon_url: string | null;
	is_live: boolean;
}

export interface SearchLivetvChannelDocument {
	id: string;
	name: string;
	lcn: number | null;
	network: string | null;
	region: string | null;
	type_label: string;
	logo_url: string | null;
	hd: boolean;
	enabled: boolean;
	has_guide: boolean;
}

export interface SearchLivetvGuideDocument {
	id: string;
	channel_id: string;
	channel_name: string;
	title: string;
	episode_title: string | null;
	synopsis: string | null;
	genres: string[];
	start_time: number;
	start_time_iso: string;
	end_time_iso: string;
	image_url: string | null;
	is_now: boolean;
}

/** A single search hit with type discrimination */

export type SearchHit =
	| ({ type: 'book' } & SearchBookDocument)
	| ({ type: 'author' } & SearchAuthorDocument)
	| ({ type: 'series' } & SearchSeriesDocument)
	| ({ type: 'genre' } & SearchGenreDocument)
	| ({ type: 'page' } & SearchPageDocument)
	| ({ type: 'command' } & SearchCommandDocument)
	| ({ type: 'movie' } & SearchMovieDocument)
	| ({ type: 'tv_show' } & SearchTvShowDocument)
	| ({ type: 'tv_season' } & SearchTvSeasonDocument)
	| ({ type: 'tv_episode' } & SearchTvEpisodeDocument)
	| ({ type: 'person' } & SearchPersonDocument)
	| ({ type: 'transcript' } & TranscriptSearchResult)
	| ({ type: 'iptv_channel' } & SearchIptvChannelDocument)
	| ({ type: 'iptv_epg' } & SearchIptvEpgDocument)
	| ({ type: 'livetv_channel' } & SearchLivetvChannelDocument)
	| ({ type: 'livetv_guide' } & SearchLivetvGuideDocument);

export interface SearchMediaRootFileDocument {
	id: string;
	file_name: string;
	file_path: string;
	media_root_id: string;
	media_root_name: string;
	match_status: string;
	entity_type: string | null;
	show_name: string | null;
	movie_title: string | null;
	book_title: string | null;
	series_name: string | null;
}

/**
 * Unified search response with federated results.
 * `top_hits` contains the best hit of each type, ordered by relevance score.
 * `remaining` contains all other results in relevance order.
 */

export interface TitleSuggestion {
	title: string;
	media_type: string;
	source: string;
}

/** Popular titles that start the way the query does, for finishing it. */
export async function getTitleSuggestions(
	q: string,
	media: string[],
	limit: number
): Promise<TitleSuggestion[]> {
	const r = await request<{ suggestions: TitleSuggestion[] }>(
		`/api/v1/admin/search/suggestions${buildQueryString({ q, media: media.join(','), limit })}`
	);
	return r.suggestions;
}

export interface UnifiedSearchResponse {
	top_hits: SearchHit[];
	remaining: SearchHit[];
	/** Types with hits beyond these; ask again with `types` and `offset`. */
	has_more?: SearchHit['type'][];
	/** Matches per type, estimated. Types with none are absent, and Kids profiles get none. */
	totals?: Partial<Record<SearchHit['type'] | 'audiobook' | 'audiobook_only', number>>;
}

/** Legacy types for backward compatibility */

export type UnifiedSearchBook = SearchBookDocument;

export type UnifiedSearchAuthor = SearchAuthorDocument;

export type UnifiedSearchSeries = SearchSeriesDocument;

/** Holds a search to the films and shows it is true of. */
export interface TitleNarrowing {
	genre?: string;
	min_score?: string;
	year_from?: string;
	year_to?: string;
}

/**
 * Unified search across all entity types using MeiliSearch federated search.
 * Returns results ranked by relevance, with top_hits containing the best
 * hit of each type and remaining containing everything else.
 */

export async function unifiedSearch(
	query: string,
	limit = 5,
	types: SearchHit['type'][] = [],
	offset = 0,
	narrow: TitleNarrowing = {}
): Promise<UnifiedSearchResponse> {
	return request(
		`/api/v1/admin/search${buildQueryString({ q: query, limit, types: types.join(','), offset: offset || undefined, ...narrow })}`
	);
}

/** Something the library holds, or a title the server knows from TMDB or Hardcover. */
export type WallEntry =
	{ from: 'library'; hit: SearchHit } | { from: 'catalogue'; item: DiscoverItem };

/** The library and known titles ranked as one. No provider is asked, so it is quick. */
export async function searchWall(
	q: string,
	limit: number,
	narrow: TitleNarrowing = {}
): Promise<WallEntry[]> {
	const r = await request<{ items: WallEntry[] }>(
		`/api/v1/admin/search/wall${buildQueryString({ q, limit, ...narrow })}`
	);
	return r.items;
}

/** A settings group, section or field from the API's settings catalogue. */
export interface SettingHit {
	id: string;
	kind: 'group' | 'section' | 'field';
	key: string | null;
	label: string;
	help: string;
	group_label: string;
	section_title: string | null;
	/** Web path that opens it, with `?find=` to scroll to and highlight it. */
	path: string;
	admin_only: boolean;
	advanced: boolean;
	aliases: string[];
}

/** Typo-tolerant settings search; the server leaves out admin-only settings for everyone else. */
export async function searchSettings(query: string, limit = 20): Promise<SettingHit[]> {
	const res = await request<{ hits: SettingHit[] }>(
		`/api/v1/admin/settings/search${buildQueryString({ q: query, limit })}`
	);
	return res.hits;
}

/**
 * Trigger a full reindex of all search indexes
 */

export async function triggerReindex(): Promise<{ message: string; job_id: string }> {
	return request('/api/v1/admin/search/reindex', { method: 'POST' });
}

/**
 * Trigger an enrichment backfill (thumbnails + LUFS for files missing them)
 *
 * `mediaType` restricts the walk to one kind. This pass decodes every file it
 * touches, and the library holds ~16x as many episode files as movie files, so
 * a change that only affects one kind should not re-analyse the rest.
 */

export async function triggerEnrichmentBackfill(
	opts: { allVideo?: boolean; mediaType?: MediaScope } = {}
): Promise<{ job_id: string }> {
	return request('/api/v1/admin/playback/enrich-backfill', {
		method: 'POST',
		body: JSON.stringify({
			all_video: opts.allVideo ?? false,
			media_type: opts.mediaType ?? null
		})
	});
}

/**
 * Run the media integrity check now.
 *
 * `stampOnly` compares each file against the size and mtime its cache was built
 * from — free, and what the daily schedule already does. The full pass also
 * samples file contents for the empty blocks an unfinished download leaves,
 * which reads ~768 KB per file across the library.
 *
 * `remediate` deletes what the content sample flags, so it needs a human call.
 * `remediateMissing` only drops rows whose file is already gone from disk,
 * which is what frees the episode to be wanted again; the daily schedule
 * already does that much.
 */

export async function runIntegrityCheck(
	opts: { stampOnly?: boolean; remediate?: boolean; remediateMissing?: boolean } = {}
): Promise<{ job_id: string }> {
	return request('/api/v1/admin/playback/integrity-check', {
		method: 'POST',
		body: JSON.stringify({
			stamp_only: opts.stampOnly ?? false,
			remediate: opts.remediate ?? false,
			remediate_missing: opts.remediateMissing ?? false
		})
	});
}

/**
 * Queue skip detection across the library.
 *
 * One job per season (detection is season-scoped) plus one per movie. By
 * default only content whose cache is newer than its last detection is queued;
 * `force` re-detects everything, which is what you want after changing the
 * detection logic itself.
 *
 * `mediaType` narrows the run to `'movie'` or `'episode'`. Detection runs a
 * credit-text classify per file on both paths, so a forced run over
 * everything is a full-library GPU pass — scope it when only one path changed.
 */

export async function rerunSkipDetect(
	force = false,
	mediaType?: MediaScope
): Promise<{
	queued: number;
	failed: number;
	seasons: number;
	movies: number;
	forced: boolean;
	media_type: MediaScope | null;
}> {
	return request('/api/v1/admin/playback/skip-detect-rerun', {
		method: 'POST',
		body: JSON.stringify({ force, media_type: mediaType ?? null })
	});
}

/**
 * Trigger a reindex of transcript indexes only (audiobook transcriptions and ebook text)
 */

export async function reindexTranscripts(): Promise<{ message: string; job_id: string }> {
	return request('/api/v1/admin/search/reindex', {
		method: 'POST',
		body: JSON.stringify({ entity_types: ['transcripts'] })
	});
}

// Recents (Command Palette Frecency)
