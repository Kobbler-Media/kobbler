// Bounded retries: a one-off playlist hiccup recovers quietly, a server that
// has declared the stream dead reaches the error path quickly.
const policy = (retries: number) => ({
	default: {
		maxTimeToFirstByteMs: 10_000,
		maxLoadTimeMs: 20_000,
		timeoutRetry: { maxNumRetry: retries, retryDelayMs: 500, maxRetryDelayMs: 2000 },
		errorRetry: { maxNumRetry: retries, retryDelayMs: 500, maxRetryDelayMs: 2000 }
	}
});

export const LIVE_SYNC_DURATION_S = 20;

export function hlsConfig(live: boolean): Record<string, unknown> {
	const common = {
		lowLatencyMode: false,
		manifestLoadingTimeOut: 20_000,
		manifestLoadPolicy: policy(2),
		playlistLoadPolicy: policy(4),
		fragLoadPolicy: { default: { ...policy(4).default, errorRetry: policy(6).default.errorRetry } }
	};
	if (live) {
		// liveMaxLatencyDuration well past the 4s IPTV segment: near it, hls.js
		// jumps forward at every fragment to hold the cap.
		return { ...common, liveSyncDuration: LIVE_SYNC_DURATION_S, liveMaxLatencyDuration: 45 };
	}
	return {
		...common,
		maxBufferLength: 30,
		maxMaxBufferLength: 30,
		backBufferLength: Infinity,
		// The server's EVENT playlists read as live to hls.js; without a zero
		// holdback it waits for three segments before starting.
		liveSyncDuration: 0,
		startPosition: 0
	};
}

/**
 * The plain-language reason the API puts on a failed playlist or segment
 * (X-Kobbler-Error). hls.js never exposes an error body, only the request:
 * an XMLHttpRequest from its XHR loader or a Response from its fetch loader.
 */
export function serverReason(networkDetails: unknown): string | null {
	const d = networkDetails as {
		getResponseHeader?: (n: string) => string | null;
		headers?: { get?: (n: string) => string | null };
	} | null;
	const value =
		typeof d?.getResponseHeader === 'function'
			? d.getResponseHeader('X-Kobbler-Error')
			: d?.headers?.get?.('X-Kobbler-Error');
	return value?.trim() || null;
}

/** Where a session's playback starts on the client: 0 means nowhere to go. */
export function initialSeek(session: { start_time?: number }, start: number): number {
	if ((session.start_time ?? 0) > 0) return 0;
	return start > 5 ? start : 0;
}

export function inBuffer(
	buffered: { length: number; start(i: number): number; end(i: number): number },
	t: number
): boolean {
	for (let i = 0; i < buffered.length; i++) {
		if (t >= buffered.start(i) && t <= buffered.end(i)) return true;
	}
	return false;
}
