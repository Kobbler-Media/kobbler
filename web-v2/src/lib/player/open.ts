import * as api from '#lib/api/index.js';
import type { LivetvAdBreak, PlaybackSessionResponse, SkipSegment } from '#lib/api/types.js';
import { toasts } from '@koblibs/ui';
import type { EngineDeps, OpenOptions } from './engine.svelte.js';
import { loadHls } from './loadHls.js';
import { isLiveKind, openPlan, type PlayRequest } from './request.js';
import type { StreamSource } from './stream/source.svelte.js';

function adSegment(b: LivetvAdBreak): SkipSegment {
	return {
		segment_type: 'ad_break',
		start_seconds: b.start_seconds,
		end_seconds: b.end_seconds,
		confidence: b.confidence ?? undefined,
		source: b.method
	};
}

/** Ad breaks live on their own endpoint and may not be detected yet: none is fine. */
async function recordingSession(id: string): Promise<PlaybackSessionResponse> {
	const [s, breaks] = await Promise.all([
		api.getLivetvRecordingPlayback(id),
		api.getLivetvAdBreaks(id).catch(() => ({ items: [] as LivetvAdBreak[] }))
	]);
	return { ...s, skip_segments: [...(s.skip_segments ?? []), ...breaks.items.map(adSegment)] };
}

export function openSession(req: PlayRequest, o: OpenOptions): Promise<PlaybackSessionResponse> {
	const capabilities = o.capabilities ?? api.detectCapabilities();
	const plan = openPlan(req, o.start, capabilities);
	switch (plan.api) {
		case 'iptv':
			return api.createIptvSession({
				channel_id: plan.channelId,
				source_id: plan.sourceId,
				capabilities
			});
		case 'iptv-catchup':
			return api.catchupIptv(plan.channelId, plan.epgId, plan.sourceId).catch((e) => {
				toasts.error('Catch-up is not available for that programme, playing live instead', e);
				return api.createIptvSession({
					channel_id: plan.channelId,
					source_id: plan.sourceId,
					capabilities
				});
			});
		case 'livetv-recording':
			return recordingSession(plan.recordingId);
		case 'playback':
			return api.createPlaybackSession(
				o.audio != null ? { ...plan.params, audio_track_index: o.audio } : plan.params
			);
	}
}

export function engineDeps(req: PlayRequest, stream: StreamSource | null = null): EngineDeps {
	return {
		open: (o) => (stream ? stream.open(o) : openSession(req, o)),
		seek: api.seekPlayback,
		switchAudio: api.switchAudioTrack,
		destroy: api.destroyPlaybackSession,
		heartbeat: api.heartbeatSession,
		status: api.getPlaybackSessionStatus,
		decodeError: api.reportPlaybackDecodeError,
		loadHls,
		live: isLiveKind(req),
		managed: !(req.kind === 'recording' && req.source === 'livetv')
	};
}
