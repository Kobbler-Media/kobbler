import { afterEach, expect, it, vi } from 'vitest';
import { destroyLivetvSession, postLivetvWatchEvent } from './livetv.js';
import { destroyPlaybackSession } from './playback.js';
import { deleteStreamSession } from './stream.js';

afterEach(() => vi.unstubAllGlobals());

const watched = {
	channel_id: 'c',
	started_at: '2026-12-24T10:00:00Z',
	ended_at: '2026-12-24T10:10:00Z',
	watched_secs: 600,
	source: 'live'
};

it.each([
	['a tuner', () => destroyLivetvSession('s')],
	['what was watched', () => postLivetvWatchEvent(watched)],
	['a playback session', () => destroyPlaybackSession('s')],
	['a stream', () => deleteStreamSession('s')]
])('%s is let go of even as the page closes', async (_n, send) => {
	const fetch = vi.fn(
		async (_url: string, _init?: RequestInit) => new Response(null, { status: 204 })
	);
	vi.stubGlobal('fetch', fetch);
	await send();
	expect(fetch.mock.calls[0][1]?.keepalive).toBe(true);
});
