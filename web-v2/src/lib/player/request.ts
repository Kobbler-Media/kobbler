import type { ClientCapabilities } from '#lib/api/capabilities.js';
import type { CreateSessionParams } from '#lib/api/playback.js';

export const PLAY_KINDS = ['movie', 'episode', 'event', 'extra', 'recording', 'channel'] as const;
export type PlayKind = (typeof PLAY_KINDS)[number];

export interface PlayRequest {
	kind: PlayKind;
	id: string;
	/** ?from=<seconds>: an explicit start, 0 for "start over". Null resumes. */
	from: number | null;
	/** ?file=<id>: the version the viewer picked rather than the preferred one. */
	fileId: string | null;
	/** A movie extra: the disc file and which of its playlists. */
	extra: { fileId: string | null; playlist: number | null } | null;
	/** Channels and recordings come from the Live TV tuner unless ?source=iptv. */
	source: 'livetv' | 'iptv';
	/** ?stream=<source id>: one IPTV source of the channel instead of the best. */
	streamId: string | null;
	/** ?catchup=<guide entry id>: a channel's past programme instead of live. */
	catchup: string | null;
	/**
	 * ?debrid=1: a movie, episode or sports event with no file, played from the debrid service.
	 * ?discover=<provider> is a title not in the library yet: the id is the
	 * provider's (the show's, with ?season and ?episode) and the first stream adds it.
	 */
	debrid: { discover: string | null; season: number | null; episode: number | null } | null;
}

function num(v: string | null): number | null {
	if (v === null || v.trim() === '') return null;
	const n = Number(v);
	return Number.isFinite(n) && n >= 0 ? n : null;
}

export function parsePlayRequest(kind: string, id: string, q: URLSearchParams): PlayRequest | null {
	if (!(PLAY_KINDS as readonly string[]).includes(kind) || !id) return null;
	const k = kind as PlayKind;
	const extraFile = q.get('extra');
	const playlist = num(q.get('playlist'));
	const extra =
		k === 'extra' || extraFile !== null ? { fileId: extraFile || null, playlist } : null;
	return {
		kind: k === 'movie' && extra ? 'extra' : k,
		id,
		from: extra ? 0 : num(q.get('from')),
		fileId: q.get('file') || null,
		extra,
		source: q.get('source') === 'iptv' ? 'iptv' : 'livetv',
		streamId: k === 'channel' ? q.get('stream') || null : null,
		catchup: k === 'channel' ? q.get('catchup') || null : null,
		debrid: extra ? null : debridOf(k, q)
	};
}

/** What a link to the player asks for. */
export function requestAt(href: string): PlayRequest | null {
	const url = new URL(href, 'http://app');
	const [kind, id] = url.pathname.split('/').slice(-2).map(decodeURIComponent);
	return parsePlayRequest(kind, id, url.searchParams);
}

/** Sports events are episodes to the debrid search. */
const STREAMS: readonly PlayKind[] = ['movie', 'episode', 'event'];

function debridOf(kind: PlayKind, q: URLSearchParams): PlayRequest['debrid'] {
	if (!STREAMS.includes(kind)) return null;
	const discover = kind === 'event' ? null : q.get('discover') || null;
	if (!discover && q.get('debrid') !== '1') return null;
	return {
		discover,
		season: discover ? num(q.get('season')) : null,
		episode: discover ? num(q.get('episode')) : null
	};
}

/** A title with no file plays from the debrid service even when its link didn't know to say so:
 *  Up next lists both. */
export function forLibrary(req: PlayRequest, hasFile: boolean): PlayRequest {
	const streams = !hasFile && !req.fileId && STREAMS.includes(req.kind);
	return streams && !req.debrid
		? { ...req, debrid: { discover: null, season: null, episode: null } }
		: req;
}

/** What this request saves progress against; extras, recordings and channels save nothing. */
export function progressTarget(req: PlayRequest): 'movie' | 'episode' | null {
	if (req.kind === 'movie') return 'movie';
	if (req.kind === 'episode' || req.kind === 'event') return 'episode';
	return null;
}

export function isLiveKind(req: PlayRequest): boolean {
	return req.kind === 'channel' && !req.catchup;
}

export function resumeHref(href: string): string | null {
	const url = new URL(href);
	if (!url.searchParams.has('from')) return null;
	url.searchParams.delete('from');
	return url.toString();
}

/** Where playback opens: an explicit ?from wins, a finished title starts over. */
export function startPosition(
	req: PlayRequest,
	saved: { position: number | null | undefined; watched: boolean | null | undefined } | null
): number {
	if (req.from !== null) return req.from;
	if (!progressTarget(req) || !saved || saved.watched) return 0;
	const p = saved.position ?? 0;
	return p > 5 ? p : 0;
}

export type OpenPlan =
	| { api: 'playback'; params: CreateSessionParams }
	| { api: 'iptv'; channelId: string; sourceId: string | undefined }
	| { api: 'iptv-catchup'; channelId: string; epgId: string; sourceId: string | undefined }
	| { api: 'livetv-recording'; recordingId: string };

export function openPlan(
	req: PlayRequest,
	start: number,
	capabilities: ClientCapabilities
): OpenPlan {
	const start_time = start > 5 ? start : undefined;
	switch (req.kind) {
		case 'channel':
			return req.catchup
				? {
						api: 'iptv-catchup',
						channelId: req.id,
						epgId: req.catchup,
						sourceId: req.streamId ?? undefined
					}
				: { api: 'iptv', channelId: req.id, sourceId: req.streamId ?? undefined };
		case 'recording':
			return req.source === 'iptv'
				? { api: 'playback', params: { media_type: 'recording', file_id: req.id, capabilities } }
				: { api: 'livetv-recording', recordingId: req.id };
		case 'extra':
			return {
				api: 'playback',
				params: {
					media_type: 'movie',
					...(req.extra?.fileId ? { file_id: req.extra.fileId } : { media_id: req.id }),
					disc_playlist: req.extra?.playlist ?? undefined,
					capabilities
				}
			};
		default: {
			const media_type = req.kind === 'movie' ? 'movie' : 'episode';
			return {
				api: 'playback',
				params: {
					media_type,
					...(req.fileId ? { file_id: req.fileId } : { media_id: req.id }),
					capabilities,
					start_time
				}
			};
		}
	}
}
