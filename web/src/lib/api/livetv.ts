// Ported from the old web's src/lib/api/client.ts.

import { buildQueryString, request } from './client.js';
import type {
	LivetvAdBreak,
	LivetvBufferState,
	LivetvBulkAction,
	LivetvChannel,
	LivetvCuratedPatch,
	LivetvDiscoveredTuner,
	LivetvFacets,
	LivetvFollow,
	LivetvFollowAiring,
	LivetvFollowMatch,
	LivetvGuideChannel,
	LivetvGuideEntry,
	LivetvLease,
	LivetvOnNow,
	LivetvRecording,
	LivetvRecordingStatus,
	LivetvSeriesRule,
	LivetvSeriesRuleInput,
	LivetvSeriesRulePreview,
	LivetvSession,
	LivetvTuner,
	LivetvWatchEventInput,
	PlaybackSessionResponse
} from './types.js';
import type { ClientCapabilities } from './capabilities.js';

export interface LivetvChannelQuery {
	[key: string]: string | number | boolean | undefined;
	search?: string;
	network?: string;
	region?: string;
	kind?: string;
	hd?: boolean;
	enabled?: boolean;
	favourite?: boolean;
	has_guide?: boolean;
	mux?: string;
	with_now?: boolean;
	sort?: string;
	limit?: number;
	offset?: number;
}

export interface LivetvChannelsResponse {
	items: LivetvChannel[];
	total: number;
	facets: LivetvFacets;
}

export interface LivetvNowRow {
	channel: LivetvChannel;
	now: LivetvGuideEntry | null;
	next: LivetvGuideEntry | null;
}

export interface LivetvGuideQuery {
	[key: string]: string | boolean | undefined;
	from?: string;
	to?: string;
	channel_ids?: string;
	search?: string;
	genre?: string;
	/** One row for channels that show the same thing. */
	stacked?: boolean;
}

export async function getLivetvTuners(): Promise<{ items: LivetvTuner[] }> {
	return request('/api/v1/admin/livetv/tuners');
}

export async function discoverLivetvTuners(): Promise<{
	candidates?: LivetvDiscoveredTuner[];
}> {
	return request('/api/v1/admin/livetv/tuners', {
		method: 'POST',
		body: JSON.stringify({ discover: true })
	});
}

export async function addLivetvTuner(baseUrl: string): Promise<LivetvTuner> {
	return request('/api/v1/admin/livetv/tuners', {
		method: 'POST',
		body: JSON.stringify({ base_url: baseUrl })
	});
}

export async function deleteLivetvTuner(id: string, force = false): Promise<void> {
	const query = force ? '?force=true' : '';
	return request(`/api/v1/admin/livetv/tuners/${id}${query}`, { method: 'DELETE' });
}

export async function scanLivetvTuner(id: string): Promise<{ job_id: string }> {
	return request(`/api/v1/admin/livetv/tuners/${id}/scan`, { method: 'POST' });
}

export async function syncLivetvGuide(id: string): Promise<{ job_id: string }> {
	return request(`/api/v1/admin/livetv/tuners/${id}/guide-sync`, { method: 'POST' });
}

export async function getLivetvChannels(
	params?: LivetvChannelQuery
): Promise<LivetvChannelsResponse> {
	return request(`/api/v1/admin/livetv/channels${buildQueryString(params ?? {})}`);
}

export async function updateLivetvChannel(
	id: string,
	patch: LivetvCuratedPatch
): Promise<LivetvChannel> {
	return request(`/api/v1/admin/livetv/channels/${id}`, {
		method: 'PATCH',
		body: JSON.stringify(patch)
	});
}

export async function bulkUpdateLivetvChannels(
	ids: string[],
	action: LivetvBulkAction
): Promise<{ updated: number }> {
	return request('/api/v1/admin/livetv/channels/bulk', {
		method: 'POST',
		body: JSON.stringify({ ids, action })
	});
}

export async function getLivetvGuide(
	params?: LivetvGuideQuery
): Promise<{ channels: LivetvGuideChannel[] }> {
	return request(`/api/v1/admin/livetv/guide${buildQueryString(params ?? {})}`);
}

/** What each channel shows now, in guide order. */
export async function getLivetvGuideNow(): Promise<{ items: LivetvNowRow[] }> {
	return request('/api/v1/admin/livetv/guide/now?stacked=true');
}

export async function getLivetvGuideEntry(id: string): Promise<LivetvGuideEntry> {
	return request(`/api/v1/admin/livetv/guide/${id}`);
}

export async function getLivetvFollows(): Promise<{ items: LivetvFollow[] }> {
	return request('/api/v1/admin/livetv/follows');
}

export async function createLivetvFollow(
	term: string,
	match: LivetvFollowMatch
): Promise<LivetvFollow> {
	return request('/api/v1/admin/livetv/follows', {
		method: 'POST',
		body: JSON.stringify({ term, match })
	});
}

export async function deleteLivetvFollow(id: string): Promise<void> {
	return request(`/api/v1/admin/livetv/follows/${id}`, { method: 'DELETE' });
}

export async function getLivetvFollowAirings(
	hours?: number
): Promise<{ items: LivetvFollowAiring[] }> {
	return request(`/api/v1/admin/livetv/follows/airings${buildQueryString({ hours })}`);
}

export async function getLivetvLeases(): Promise<{
	total: number;
	in_use: number;
	items: LivetvLease[];
}> {
	return request('/api/v1/admin/livetv/leases');
}

export async function createLivetvSession(params: {
	channel_id: string;
	capabilities: ClientCapabilities;
}): Promise<LivetvSession> {
	return request('/api/v1/admin/livetv/sessions', {
		method: 'POST',
		body: JSON.stringify(params)
	});
}

export async function switchLivetvSessionChannel(
	sessionId: string,
	channelId: string
): Promise<LivetvSession> {
	return request(`/api/v1/admin/livetv/sessions/${sessionId}/channel`, {
		method: 'POST',
		body: JSON.stringify({ channel_id: channelId })
	});
}

export async function destroyLivetvSession(sessionId: string): Promise<void> {
	return request(`/api/v1/admin/livetv/sessions/${sessionId}`, {
		method: 'DELETE',
		keepalive: true
	});
}

export async function heartbeatLivetvSession(
	sessionId: string,
	body?: { position_seconds?: number; source?: string }
): Promise<{ ok: boolean }> {
	return request(`/api/v1/admin/livetv/sessions/${sessionId}/heartbeat`, {
		method: 'POST',
		body: JSON.stringify(body ?? {})
	});
}

export async function getLivetvSessionBuffer(sessionId: string): Promise<LivetvBufferState> {
	return request(`/api/v1/admin/livetv/sessions/${sessionId}/buffer`);
}

export async function recordLivetvSession(
	sessionId: string,
	body: { mode: 'programme' | 'open_ended'; guide_id?: string }
): Promise<LivetvRecording> {
	return request(`/api/v1/admin/livetv/sessions/${sessionId}/record`, {
		method: 'POST',
		body: JSON.stringify(body)
	});
}

export async function postLivetvWatchEvent(body: LivetvWatchEventInput): Promise<void> {
	return request('/api/v1/admin/livetv/watch-events', {
		method: 'POST',
		keepalive: true,
		body: JSON.stringify(body)
	});
}

export interface LivetvRecordingQuery {
	[key: string]: string | number | undefined;
	status?: LivetvRecordingStatus;
	from?: string;
	to?: string;
	limit?: number;
	offset?: number;
}

export async function getLivetvRecordings(
	params?: LivetvRecordingQuery
): Promise<{ items: LivetvRecording[]; total: number }> {
	return request(`/api/v1/admin/livetv/recordings${buildQueryString(params ?? {})}`);
}

export async function createLivetvRecording(
	body:
		| { guide_id: string }
		| {
				channel_id: string;
				start_time: string;
				end_time: string;
				title: string;
				padding_before_secs?: number;
				padding_after_secs?: number;
		  }
): Promise<LivetvRecording> {
	return request('/api/v1/admin/livetv/recordings', {
		method: 'POST',
		body: JSON.stringify(body)
	});
}

export async function deleteLivetvRecording(id: string): Promise<void> {
	return request(`/api/v1/admin/livetv/recordings/${id}`, { method: 'DELETE' });
}

export async function stopLivetvRecording(id: string): Promise<LivetvRecording> {
	return request(`/api/v1/admin/livetv/recordings/${id}/stop`, { method: 'POST' });
}

export async function getLivetvRecordingPlayback(id: string): Promise<PlaybackSessionResponse> {
	return request(`/api/v1/admin/livetv/recordings/${id}/playback`);
}

export async function getLivetvAdBreaks(recordingId: string): Promise<{ items: LivetvAdBreak[] }> {
	return request(`/api/v1/admin/livetv/recordings/${recordingId}/ad-breaks`);
}

export async function createLivetvAdBreak(
	recordingId: string,
	body: { start_seconds: number; end_seconds: number }
): Promise<LivetvAdBreak> {
	return request(`/api/v1/admin/livetv/recordings/${recordingId}/ad-breaks`, {
		method: 'POST',
		body: JSON.stringify(body)
	});
}

export async function updateLivetvAdBreak(
	recordingId: string,
	breakId: string,
	body: { start_seconds: number; end_seconds: number }
): Promise<LivetvAdBreak> {
	return request(`/api/v1/admin/livetv/recordings/${recordingId}/ad-breaks/${breakId}`, {
		method: 'PATCH',
		body: JSON.stringify(body)
	});
}

export async function deleteLivetvAdBreak(recordingId: string, breakId: string): Promise<void> {
	return request(`/api/v1/admin/livetv/recordings/${recordingId}/ad-breaks/${breakId}`, {
		method: 'DELETE'
	});
}

export async function getLivetvSeriesRules(): Promise<{ items: LivetvSeriesRule[] }> {
	return request('/api/v1/admin/livetv/series-rules');
}

export async function createLivetvSeriesRule(
	body: LivetvSeriesRuleInput
): Promise<LivetvSeriesRule> {
	return request('/api/v1/admin/livetv/series-rules', {
		method: 'POST',
		body: JSON.stringify(body)
	});
}

export async function updateLivetvSeriesRule(
	id: string,
	body: Partial<LivetvSeriesRuleInput>
): Promise<LivetvSeriesRule> {
	return request(`/api/v1/admin/livetv/series-rules/${id}`, {
		method: 'PATCH',
		body: JSON.stringify(body)
	});
}

export async function deleteLivetvSeriesRule(id: string): Promise<void> {
	return request(`/api/v1/admin/livetv/series-rules/${id}`, { method: 'DELETE' });
}

export async function previewLivetvSeriesRule(
	body: LivetvSeriesRuleInput
): Promise<LivetvSeriesRulePreview> {
	return request('/api/v1/admin/livetv/series-rules/preview', {
		method: 'POST',
		body: JSON.stringify(body)
	});
}

export async function getLivetvOnNow(): Promise<LivetvOnNow> {
	return request('/api/v1/admin/livetv/on-now');
}

// ── Debrid Streaming ──
