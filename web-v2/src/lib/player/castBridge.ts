import * as api from '#lib/api/index.js';
import { receiverCapabilities } from '#lib/cast/capabilities.js';
import type { InitSessionPayload } from '#lib/cast/messages.js';
import { castPayload } from '#lib/cast/payload.js';
import { remote } from '#lib/cast/remote.js';
import { castState } from '#lib/cast/state.svelte.js';
import type { PlayerEngine } from './engine.svelte.js';
import type { PlayMeta } from './meta.js';
import { openSession } from './open.js';
import { isLiveKind, progressTarget, type PlayRequest } from './request.js';

interface HandOver {
	engine: PlayerEngine;
	req: PlayRequest;
	meta: PlayMeta;
	playHref: string;
	backHref: string;
}

/**
 * Hands playback to the cast receiver, which plays on once this player is gone. A file this
 * browser direct-plays may be one the receiver cannot open, so a session is opened for the
 * receiver's own codecs where the title allows; anything else plays from the session here, and
 * its engine is left running to keep that alive. True when the engine must not be disposed.
 */
export async function castTo({
	engine,
	req,
	meta,
	playHref,
	backHref
}: HandOver): Promise<boolean> {
	const current = engine.session;
	if (!current) throw new Error('Nothing is playing yet');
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
	remote.begin(
		{
			title: meta.title,
			subtitle: meta.subtitle,
			art: meta.art ?? meta.poster,
			saveAs: target ? { type: target, id: req.id } : null,
			live: isLiveKind(req),
			film: req.kind === 'movie',
			playHref,
			backHref,
			duration: engine.duration,
			segments: current.skip_segments ?? [],
			token,
			sessionId: own?.session_id ?? null
		},
		own ? null : () => engine.dispose()
	);
	return own === null;
}
