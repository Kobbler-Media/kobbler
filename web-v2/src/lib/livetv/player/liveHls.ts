import type Hls from 'hls.js';
import { liveSyncRate, liveTargetLatency, tunerFollowLimit } from '#lib/player/liveLatency.js';

type HlsCtor = typeof Hls;

// The tuner emits a segment about every second and the server publishes the
// playlist as soon as the first lands, so an empty or 404 playlist in the first
// second is expected: retry hard and briefly rather than failing the session.
const MANIFEST_POLICY = {
	default: {
		maxTimeToFirstByteMs: 8000,
		maxLoadTimeMs: 12000,
		timeoutRetry: { maxNumRetry: 6, retryDelayMs: 250, maxRetryDelayMs: 1000 },
		errorRetry: { maxNumRetry: 12, retryDelayMs: 250, maxRetryDelayMs: 1000 }
	}
};

const FRAG_POLICY = {
	default: {
		maxTimeToFirstByteMs: 8000,
		maxLoadTimeMs: 20000,
		timeoutRetry: { maxNumRetry: 4, retryDelayMs: 250, maxRetryDelayMs: 1000 },
		errorRetry: { maxNumRetry: 6, retryDelayMs: 250, maxRetryDelayMs: 1000 }
	}
};

const LIVE_SYNC_DURATION_S = 1;
const RECOVERY_WINDOW_MS = 60_000;
const MAX_RECOVERIES = 4;

export interface LiveHls {
	load(playlistUrl: string): void;
	destroy(): void;
}

export function createLiveHls(
	Ctor: HlsCtor,
	video: HTMLVideoElement,
	onFatal: (message: string) => void
): LiveHls {
	let instance: Hls | null = null;
	let recoveries: number[] = [];
	let destroyed = false;

	function tearDown() {
		instance?.destroy();
		instance = null;
		video.playbackRate = 1;
	}

	// A tuner a hair slower than realtime eats a 1s holdback within minutes; with no
	// cushion every segment lands just in time and playback stalls once a second.
	function steer() {
		const details = instance?.latestLevelDetails;
		if (!instance || video.paused || !details?.live) return;
		const target = liveTargetLatency(
			LIVE_SYNC_DURATION_S,
			details.totalduration,
			details.targetduration
		);
		const rate = liveSyncRate({
			latency: Number.isFinite(instance.latency) ? instance.latency : null,
			targetLatency: target,
			targetDurationS: details.targetduration,
			currentRate: video.playbackRate,
			followLimitS: tunerFollowLimit(target, details.targetduration)
		});
		if (rate !== video.playbackRate) video.playbackRate = rate;
	}
	video.addEventListener('timeupdate', steer);

	function budgetLeft(): boolean {
		const cutoff = Date.now() - RECOVERY_WINDOW_MS;
		recoveries = recoveries.filter((t) => t > cutoff);
		if (recoveries.length >= MAX_RECOVERIES) return false;
		recoveries.push(Date.now());
		return true;
	}

	function load(playlistUrl: string) {
		if (destroyed) return;
		tearDown();
		const hls = new Ctor({
			lowLatencyMode: false,
			// Scrubbing back through the buffer is the point, so nothing played may be evicted.
			backBufferLength: Infinity,
			// liveMaxLatencyDuration stays unset: a latency cap drags the playhead back to
			// the live edge and undoes every scrub-back.
			liveSyncDuration: LIVE_SYNC_DURATION_S,
			maxBufferLength: 30,
			maxMaxBufferLength: 60,
			startPosition: -1,
			manifestLoadingTimeOut: 8000,
			manifestLoadPolicy: MANIFEST_POLICY,
			playlistLoadPolicy: MANIFEST_POLICY,
			fragLoadPolicy: FRAG_POLICY
		});
		instance = hls;
		hls.on(Ctor.Events.MANIFEST_PARSED, () => {
			video.play().catch(() => {});
		});
		hls.on(Ctor.Events.ERROR, (_e, data) => {
			if (!data.fatal || destroyed || instance !== hls) return;
			if (!budgetLeft()) {
				onFatal('This channel keeps dropping out. Check the aerial signal and try again.');
				return;
			}
			if (data.type === Ctor.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
			else if (data.type === Ctor.ErrorTypes.NETWORK_ERROR) hls.startLoad();
			else onFatal('The stream stopped unexpectedly.');
		});
		hls.loadSource(playlistUrl);
		hls.attachMedia(video);
	}

	return {
		load,
		destroy() {
			destroyed = true;
			video.removeEventListener('timeupdate', steer);
			tearDown();
		}
	};
}
