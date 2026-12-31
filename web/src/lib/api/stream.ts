// Ported from the old web's src/lib/api/client.ts.

import { ApiError, buildQueryString, dedup, request } from './client.js';
import type { PlaybackSessionResponse } from './types.js';
import type { ClientCapabilities } from './capabilities.js';

export interface StreamOption {
	id: string;
	release_title: string;
	size: number;
	indexer: string;
	/** A torrent's info hash, or `nzb-<sha256>` for an NZB kobload has imported. */
	release_key?: string;
	nzb_ref?: NzbRef;
	quality?: Record<string, unknown>;
	total_score: number;
	match_score: number;
	quality_score: number;
	debrid_provider: string;
	debrid_provider_id: string;
	cached: boolean;
	source_type: 'torrent' | 'usenet';
	files: Array<{ id: number; path: string; size: number }>;
	publish_date?: string;
	/** Outcome history for this release file; absent when it has none. */
	playback?: 'worked' | 'failed';
	availability?: StreamAvailability;
	group?: StreamGroup;
	audio_languages?: string[];
	reported_bad?: boolean;
	/** As a tracker or the site itself just said; absent when neither was asked. */
	seeders?: number;
	/** The `id` of the better-ranked option that is the same release from another listing. */
	copy_of?: string;
}

/** An NZB as its indexer lists it; only kobload can fetch it. */

export interface NzbRef {
	indexer_id: string;
	guid: string;
}

export type StreamAvailability = 'ready' | 'likely' | 'unknown' | 'uncached';

export type StreamGroup = 'played' | 'available' | 'uncached' | 'failed';

export interface StreamSearchResponse {
	options: StreamOption[];
	errors: string[];
	/** Release key of the last successfully used stream for this media item. */
	preferred_release_key?: string;
	/** File ID within the preferred torrent (for season packs). */
	preferred_file_id?: number;
}

export interface StreamResolveParams {
	debrid_provider_id: string;
	release_key?: string;
	magnet_url?: string;
	nzb_ref?: NzbRef;
	file_id?: number;
	media_type?: string;
	media_id?: string;
	release_title?: string;
	debrid_provider?: string;
	quality?: Record<string, unknown>;
	start_time?: number;
	capabilities?: ClientCapabilities;
	estimated_duration?: number;
	auto_create?: {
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
		// TV episode streaming: create full show→season→episode chain
		provider?: string;
		provider_id?: string;
		season_number?: number;
		episode_number?: number;
	};
}

/** The title's release already on disk, playable without a search or the debrid host. */

export async function streamLocal(
	mediaType: string,
	mediaId: string
): Promise<StreamOption | null> {
	try {
		return await request(
			`/api/v1/admin/stream/local${buildQueryString({ media_type: mediaType, media_id: mediaId })}`
		);
	} catch (e) {
		if (e instanceof ApiError && e.status === 404) return null;
		throw e;
	}
}

export async function streamSearch(params: {
	movie_id?: string;
	episode_id?: string;
	title?: string;
	year?: number;
	imdb_id?: string;
	tmdb_id?: number;
	media_type?: string;
	season?: number;
	episode?: number;
}): Promise<StreamSearchResponse> {
	const key = `streamSearch:${JSON.stringify(params)}`;
	return dedup(key, () =>
		request('/api/v1/admin/stream/search', {
			method: 'POST',
			body: JSON.stringify(params)
		})
	);
}

export interface StreamResolveCachingResponse {
	session_id: null;
	status: 'caching';
	debrid_provider_id: string;
	torrent_id: string;
}

export type StreamResolveResponse = PlaybackSessionResponse | StreamResolveCachingResponse;

export function isStreamCaching(resp: StreamResolveResponse): resp is StreamResolveCachingResponse {
	return 'status' in resp && resp.status === 'caching';
}

export async function streamResolve(params: StreamResolveParams): Promise<StreamResolveResponse> {
	return request('/api/v1/admin/stream/resolve', {
		method: 'POST',
		body: JSON.stringify(params)
	});
}

export interface StreamPause {
	reason: string;
	seconds: number;
}

// Advisory only: a server without the endpoint, or one that cannot answer, is not a pause.

export async function streamPause(providerId: string): Promise<StreamPause | null> {
	try {
		const result = await request<{ pause: StreamPause | null }>(
			`/api/v1/admin/stream/pause${buildQueryString({ provider_id: providerId })}`
		);
		return result?.pause ?? null;
	} catch {
		return null;
	}
}

export async function reportBadRelease(
	release: Pick<StreamOption, 'debrid_provider_id' | 'release_key' | 'files'>,
	bad: boolean
): Promise<void> {
	return request('/api/v1/admin/stream/bad', {
		method: 'POST',
		body: JSON.stringify({
			debrid_provider_id: release.debrid_provider_id,
			release_key: release.release_key,
			file_id: release.files[0]?.id ?? null,
			bad
		})
	});
}

export interface StreamResolveStatusResponse {
	status: 'ready' | 'downloading' | 'error';
	stream_url?: string;
	filename?: string;
	filesize?: number;
	progress?: number;
	message?: string;
}

export async function streamResolveStatus(
	providerId: string,
	torrentId: string
): Promise<StreamResolveStatusResponse> {
	return request(
		`/api/v1/admin/stream/resolve/status?provider_id=${encodeURIComponent(providerId)}&torrent_id=${encodeURIComponent(torrentId)}`
	);
}

export async function deleteStreamSession(sessionId: string): Promise<void> {
	return request(`/api/v1/admin/stream/${sessionId}`, { method: 'DELETE', keepalive: true });
}

export type StreamOutcome = { ok: true } | { ok: false; reason: string };

export async function reportStreamOutcome(
	sessionId: string,
	outcome: StreamOutcome
): Promise<void> {
	return request(`/api/v1/admin/stream/${sessionId}/outcome`, {
		method: 'POST',
		body: JSON.stringify(outcome)
	});
}

export type KeepState = 'queued' | 'downloading' | 'importing' | 'done' | 'failed';

export interface KeepStatus {
	state: KeepState;
	progress?: number;
	error?: string;
}

export async function keepStream(sessionId: string): Promise<{ job_id: string; state: KeepState }> {
	return request(`/api/v1/admin/stream/${sessionId}/keep`, { method: 'POST' });
}

export async function getKeepStatus(sessionId: string): Promise<KeepStatus> {
	return request(`/api/v1/admin/stream/${sessionId}/keep`);
}

export interface StreamPrewarmParams {
	media_type: string;
	media_id?: string;
	auto_create?: StreamResolveParams['auto_create'];
	season?: number;
	episode?: number;
	capabilities?: ClientCapabilities;
	start_time?: number;
}

export interface StreamPrewarmResponse {
	state: 'warming' | 'ready';
	prewarm_id: string;
	option?: StreamOption;
}

export async function streamPrewarm(
	params: StreamPrewarmParams
): Promise<StreamPrewarmResponse | undefined> {
	return request('/api/v1/admin/stream/prewarm', {
		method: 'POST',
		body: JSON.stringify(params)
	});
}

export async function claimStreamPrewarm(prewarmId: string): Promise<StreamResolveResponse> {
	return request(`/api/v1/admin/stream/prewarm/${prewarmId}/claim`, { method: 'POST' });
}

export async function touchStreamPrewarm(prewarmId: string): Promise<void> {
	return request(`/api/v1/admin/stream/prewarm/${prewarmId}/touch`, { method: 'POST' });
}

export async function releaseStreamPrewarm(prewarmId: string, keepalive = false): Promise<void> {
	return request(`/api/v1/admin/stream/prewarm/${prewarmId}`, { method: 'DELETE', keepalive });
}

// Stremio API Keys
