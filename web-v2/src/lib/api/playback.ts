// Video Playback
// Ported from the old web's src/lib/api/client.ts.

import { ApiError, apiFetch, dedup, request } from './client.js';
import type {
  LivetvRecording,
  PlaybackHandoffResponse,
  PlaybackSessionResponse,
  PlaybackSubtitleTrack
} from './types.js';
import type { ClientCapabilities } from './capabilities.js';
import { playbackClient } from './playback-identity.js';

/** One of file_id (an exact version) or media_id (the server picks the preferred file). */
export interface CreateSessionParams {
  media_type: 'movie' | 'episode' | 'recording';
  file_id?: string;
  media_id?: string;
  capabilities: ClientCapabilities;
  audio_track_index?: number;
  subtitle_track_index?: number;
  start_time?: number;
  /** A Blu-ray title other than the film: one of the movie's extras. */
  disc_playlist?: number;
}

export async function createPlaybackSession(params: CreateSessionParams): Promise<PlaybackSessionResponse> {
  return request('/api/v1/admin/playback/sessions', {
    method: 'POST',
    body: JSON.stringify(params)
  });
}

/**
 * The newest position any of this user's devices saved for the show (or movie)
 * `mediaId` belongs to, plus the scope id `watch_progress` events carry for it.
 */

export async function getPlaybackHandoff(
  mediaType: 'movie' | 'episode',
  mediaId: string
): Promise<PlaybackHandoffResponse> {
  return request(
    `/api/v1/admin/playback/handoff?media_type=${mediaType}&media_id=${encodeURIComponent(mediaId)}`
  );
}

/**
 * A position save that survives the page going away: keepalive lets the browser
 * finish the request after pagehide, which a normal fetch would abort.
 */
export function savePositionKeepalive(
  mediaType: 'movie' | 'episode',
  mediaId: string,
  positionSeconds: number
): void {
  const path =
    mediaType === 'movie'
      ? `/api/v1/admin/movies/${mediaId}/watch-state/position`
      : `/api/v1/admin/tv/episodes/${mediaId}/watch-state/position`;
  void fetch(path, {
    method: 'PATCH',
    keepalive: true,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ position_seconds: positionSeconds, ...playbackClient() })
  }).catch(() => {});
}

export async function getRecordingForPlayback(id: string): Promise<LivetvRecording> {
  return request(`/api/v1/admin/livetv/recordings/${id}`);
}

export async function destroyPlaybackSession(sessionId: string): Promise<void> {
  return dedup(`destroySession:${sessionId}`, () =>
    request(`/api/v1/admin/playback/sessions/${sessionId}`, {
      method: 'DELETE'
    })
  );
}

export async function heartbeatSession(sessionId: string): Promise<boolean> {
  try {
    const res = await apiFetch(`/api/v1/admin/playback/sessions/${sessionId}/heartbeat`, {
      credentials: 'include'
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface SessionFeed {
  requests_open: number;
  bytes_served: number;
  idle_ms?: number;
  source?: 'local' | 'proxy';
  downloaded_bytes?: number;
  total_bytes?: number;
  download_bps?: number;
}

export interface PlaybackSessionStatus {
  session_id: string;
  state: 'ready' | 'preparing' | 'failed';
  method: string;
  is_live: boolean;
  error?: string;
  message?: string;
  feed?: SessionFeed;
  source_readable?: boolean;
  preferred_audio_stream_index?: number;
}

export type SessionStatusResult =
  { kind: 'status'; status: PlaybackSessionStatus } | { kind: 'missing' } | { kind: 'unknown' };

export async function getPlaybackSessionStatus(sessionId: string): Promise<SessionStatusResult> {
  try {
    const status = await request<PlaybackSessionStatus>(
      `/api/v1/admin/playback/sessions/${sessionId}/status`
    );
    return { kind: 'status', status };
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 410)) return { kind: 'missing' };
    return { kind: 'unknown' };
  }
}

export async function seekPlayback(
  sessionId: string,
  timeSeconds: number
): Promise<{
  seek_generation: number;
  from_cache: boolean;
  start_time: number;
  sub_segment_offset: number;
}> {
  return request(`/api/v1/admin/playback/sessions/${sessionId}/seek`, {
    method: 'POST',
    body: JSON.stringify({ time_seconds: timeSeconds })
  });
}

/**
 * Tier-3 corruption recovery: ask the server to flip the session into transcode
 * mode and restart from the keyframe at-or-before `atSeconds` so the player can
 * reload its manifest and resume on a clean re-encoded stream.
 *
 * Resolves to `{ seek_generation }` on success — the caller appends `?g=N` to
 * the playlist URL and reloads it. Throws on 4xx/5xx; in particular 409 means
 * the session is already transcoding (don't loop).
 */

export async function reportPlaybackDecodeError(
  sessionId: string,
  atSeconds: number
): Promise<{
  seek_generation: number;
  start_time: number;
  force_video_transcode: boolean;
}> {
  return request(`/api/v1/admin/playback/sessions/${sessionId}/decode-error`, {
    method: 'POST',
    body: JSON.stringify({ at_seconds: atSeconds })
  });
}

export async function switchAudioTrack(
  sessionId: string,
  audioStreamIndex: number | null,
  resumeTime?: number,
  burnInSubtitleIndex?: number
): Promise<PlaybackSessionResponse> {
  return request(`/api/v1/admin/playback/sessions/${sessionId}/switch-audio`, {
    method: 'POST',
    body: JSON.stringify({
      audio_stream_index: audioStreamIndex,
      resume_time: resumeTime,
      burn_in_subtitle_index: burnInSubtitleIndex
    })
  });
}

export async function downloadSubtitleToSession(
  sessionId: string,
  params: {
    provider: string;
    subtitle_id: string;
    language?: string;
    is_forced?: boolean;
    is_hearing_impaired?: boolean;
  }
): Promise<PlaybackSubtitleTrack> {
  return request(`/api/v1/admin/playback/sessions/${sessionId}/subtitles`, {
    method: 'POST',
    body: JSON.stringify(params)
  });
}

