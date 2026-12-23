import { ApiError } from '#lib/api/client.js';
import { isStreamCaching } from '#lib/api/stream.js';
import type {
	StreamResolveCachingResponse,
	StreamResolveResponse,
	StreamResolveStatusResponse
} from '#lib/api/stream.js';
import type { PlaybackSessionResponse } from '#lib/api/types.js';
import { CACHE_FAILURE_REASON } from './failure.js';

const POLL_MS = 3000;
export const CACHING_QUEUED_AFTER_MS = 20_000;

export interface CachingState {
	progress: number;
	note: string;
}

export interface CacheWaitDeps {
	status: (providerId: string, torrentId: string) => Promise<StreamResolveStatusResponse>;
	/** Resolves the release again once the debrid service has it. */
	resolveReady: () => Promise<StreamResolveResponse>;
	onProgress: (state: CachingState) => void;
	signal: AbortSignal;
	provider?: string;
}

export class StreamAbortedError extends Error {
	constructor() {
		super('Stream cancelled');
		this.name = 'StreamAbortedError';
	}
}

export function cachingNote(progress: number, elapsedMs: number, provider?: string): string {
	const who = provider === 'torrent' ? 'Transmission' : provider?.trim() || 'your debrid service';
	if (progress > 0) return `Downloading on ${who}`;
	if (elapsedMs >= CACHING_QUEUED_AFTER_MS)
		return `Waiting in line on ${who}. It hasn't started downloading yet.`;
	return `Asking ${who} to fetch it`;
}

export function waitForCache(
	caching: StreamResolveCachingResponse,
	d: CacheWaitDeps
): Promise<PlaybackSessionResponse> {
	const started = Date.now();
	const report = (progress: number, message?: string) =>
		d.onProgress({
			progress,
			note: message ?? cachingNote(progress, Date.now() - started, d.provider)
		});
	return new Promise((resolve, reject) => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const onAbort = () => {
			clearTimeout(timer);
			reject(new StreamAbortedError());
		};
		if (d.signal.aborted) return onAbort();
		d.signal.addEventListener('abort', onAbort, { once: true });
		const settle = (fn: () => void) => {
			d.signal.removeEventListener('abort', onAbort);
			fn();
		};
		const tick = async () => {
			try {
				const status = await d.status(caching.debrid_provider_id, caching.torrent_id);
				if (d.signal.aborted) return;
				if (status.status === 'error') {
					const message = status.message ?? 'The download failed on your debrid service.';
					return settle(() =>
						reject(new ApiError(502, message, CACHE_FAILURE_REASON, status.message))
					);
				}
				if (status.status === 'ready') {
					report(1);
					const session = await d.resolveReady();
					if (d.signal.aborted) return;
					if (!isStreamCaching(session)) return settle(() => resolve(session));
				} else {
					report(status.progress ?? 0, status.message);
				}
				timer = setTimeout(tick, POLL_MS);
			} catch (e) {
				if (!d.signal.aborted) settle(() => reject(e));
			}
		};
		report(0);
		timer = setTimeout(tick, POLL_MS);
	});
}
