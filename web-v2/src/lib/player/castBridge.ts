import * as api from '#lib/api/index.js';
import { receiverCapabilities } from '#lib/cast/capabilities.js';
import type { InitSessionPayload } from '#lib/cast/messages.js';
import { castPayload } from '#lib/cast/payload.js';
import { castState } from '#lib/cast/state.svelte.js';
import type { PlayerEngine } from './engine.svelte.js';
import type { PlayMeta } from './meta.js';
import { openSession } from './open.js';
import { progressTarget, type PlayRequest } from './request.js';

/**
 * Hand playback to the cast receiver. A file this browser direct-plays may be
 * one the receiver cannot open, so a session is opened for the receiver's own
 * codecs where the title allows; live and recordings reuse this one.
 */
export async function castTo(
	engine: PlayerEngine,
	req: PlayRequest,
	meta: PlayMeta
): Promise<string | null> {
	const current = engine.session;
	if (!current) return null;
	const position = engine.position;
	engine.pause();
	const { token } = await api.createPlaybackToken(24);
	const capabilities = await receiverCapabilities(castState.device() ?? '');
	const own =
		engine.managed && req.kind !== 'channel' && !req.debrid
			? await openSession(req, { start: position, audio: engine.activeAudio, capabilities }).catch(
					() => null
				)
			: null;
	const target = progressTarget(req);
	const mediaType: InitSessionPayload['mediaType'] =
		req.kind === 'channel' ? 'live' : req.kind === 'recording' ? 'recording' : (target ?? 'movie');
	castState.load(
		castPayload({
			baseUrl: location.origin,
			token,
			session: own ?? current,
			startOffset: own ? (own.start_time ?? 0) : engine.seekOffset,
			fallbackDuration: engine.duration,
			mediaId: target ? req.id : null,
			mediaType,
			capabilities,
			title: meta.title,
			subtitle: meta.subtitle,
			poster: meta.poster ?? meta.art
		}),
		position
	);
	return token;
}

export function releaseCastToken(token: string | null) {
	if (token) void api.revokePlaybackToken(token).catch(() => {});
}
