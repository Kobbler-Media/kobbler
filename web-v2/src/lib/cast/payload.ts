import type { ClientCapabilities } from '#lib/api/capabilities.js';
import type { PlaybackSessionResponse } from '#lib/api/types.js';
import type { InitSessionPayload } from './messages.js';

export interface CastContext {
	baseUrl: string;
	token: string;
	session: PlaybackSessionResponse;
	/** The receiver's playlist starts where its transcode began. */
	startOffset: number;
	fallbackDuration: number;
	mediaId: string | null;
	mediaType: InitSessionPayload['mediaType'];
	capabilities: ClientCapabilities;
	title: string;
	subtitle?: string | null;
	poster?: string | null;
}

/** The receiver calls the API from another origin, so every URL is made absolute. */
export function qualify(baseUrl: string, url: string | null | undefined): string | null {
	if (!url) return null;
	return /^https?:\/\//.test(url) ? url : `${baseUrl}${url}`;
}

export function castPayload(c: CastContext): InitSessionPayload {
	const s = c.session;
	const q = (u: string | null | undefined) => qualify(c.baseUrl, u);
	return {
		baseUrl: c.baseUrl,
		token: c.token,
		sessionId: s.session_id,
		mediaId: c.mediaId,
		mediaType: c.mediaType,
		playlistUrl: q(s.playlist_url),
		directUrl: q(s.direct_url),
		method: s.playlist_url ? 'hls' : 'direct_play',
		duration: s.duration_seconds || c.fallbackDuration,
		subtitles: s.subtitles.map((t) => ({ ...t, url: q(t.url) })),
		audioTracks: s.audio_tracks,
		thumbnailsUrl: q(s.thumbnails_url),
		chapters: s.chapters ?? [],
		skipSegments: s.skip_segments ?? [],
		capabilities: c.capabilities,
		startOffset: s.playlist_url ? c.startOffset : 0,
		metadata: {
			title: c.title,
			subtitle: c.subtitle ?? undefined,
			posterUrl: q(c.poster) ?? undefined
		}
	};
}
