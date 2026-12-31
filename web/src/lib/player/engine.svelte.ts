import type Hls from 'hls.js';
import type { ErrorData } from 'hls.js';
import type { ClientCapabilities } from '#lib/api/capabilities.js';
import type { PlaybackSessionResponse } from '#lib/api/types.js';
import { ApiError } from '#lib/api/client.js';
import type { SessionStatusResult } from '#lib/api/playback.js';
import { startingAudio } from './audioPreference.js';
import {
	hlsConfig,
	inBuffer,
	initialSeek,
	LIVE_SYNC_DURATION_S,
	serverReason
} from './hlsConfig.js';
import { liveSyncRate, liveTargetLatency } from './liveLatency.js';
import { reconnectStep } from './reconnect.js';
import { superviseStart } from './startLiveness.js';

export type HlsClass = typeof Hls;

export interface OpenOptions {
	start: number;
	audio?: number | null;
	/** Another device's codecs, for a session opened on its behalf (cast). */
	capabilities?: ClientCapabilities;
}

export interface EngineDeps {
	/** The whole open path for this title; retry and recovery run it again. */
	open: (o: OpenOptions) => Promise<PlaybackSessionResponse>;
	seek: (
		sid: string,
		t: number
	) => Promise<{
		seek_generation: number;
		from_cache: boolean;
		start_time: number;
		sub_segment_offset: number;
	}>;
	switchAudio: (
		sid: string,
		audio: number | null,
		resume?: number,
		burnIn?: number
	) => Promise<PlaybackSessionResponse>;
	destroy: (sid: string) => Promise<void>;
	heartbeat: (sid: string) => Promise<boolean>;
	status: (sid: string) => Promise<SessionStatusResult>;
	decodeError: (sid: string, at: number) => Promise<{ seek_generation: number }>;
	loadHls: () => Promise<HlsClass | null>;
	live: boolean;
	/** False when the server keeps no playback session (a Live TV recording's own playlist). */
	managed?: boolean;
}

export type Phase = 'idle' | 'opening' | 'ready' | 'failed';

/** An open that already knows trying again cannot help, so recovery stops at once. */
export class OpenRefused extends Error {}

const HEARTBEAT_MS = 120_000;
const RECOVERY_BACKOFFS_MS = [0, 3_000, 6_000, 12_000, 20_000];
const RECOVERY_WINDOW_MS = 90_000;
const MAX_RECOVERIES_IN_WINDOW = 4;
const MAX_MEDIA_RECOVERIES = 3;
const MAX_NETWORK_RETRIES = 5;
const RETRYABLE_NETWORK = new Set([
	'levelEmptyError',
	'levelLoadError',
	'manifestLoadError',
	'fragLoadError',
	'levelLoadTimeOut',
	'fragLoadTimeOut'
]);

function message(e: unknown, fallback: string): string {
	return e instanceof Error && e.message ? e.message : fallback;
}

export function openError(e: unknown): string {
	if (e instanceof ApiError && e.status === 404) return 'There is no playable file for this title.';
	if (e instanceof ApiError && e.status === 403) return 'This profile cannot play this title.';
	// A 500's message is the server's internal error text, ids and all.
	if (e instanceof ApiError && e.status === 500)
		return 'The server could not start playback. Try again in a moment.';
	const m = message(e, 'Playback could not start.');
	return m.charAt(0).toUpperCase() + m.slice(1);
}

/**
 * One title's playback: the server session, the media pipeline (direct src or
 * hls.js) on a <video>, server-side seeks and recovery. UI-free so it can be
 * driven by tests with a fake element.
 */
export class PlayerEngine {
	phase = $state<Phase>('idle');
	error = $state<string | null>(null);
	session = $state<PlaybackSessionResponse | null>(null);
	playing = $state(false);
	waiting = $state(true);
	ended = $state(false);
	mediaTime = $state(0);
	seekOffset = $state(0);
	/** Where a seek is headed; the scrubber shows it until the stream lands there. */
	seekTarget = $state<number | null>(null);
	duration = $state(0);
	bufferedEnd = $state(0);
	activeAudio = $state<number | null>(null);
	videoWidth = $state(0);
	videoHeight = $state(0);
	startHeld = $state(false);
	startNote = $state<string | null>(null);
	/** The server was told that this browser cannot decode the stream. */
	reported = $state(false);
	/** Bumped whenever the media pipeline is rebuilt, so subtitles re-attach. */
	generation = $state(0);

	onEnded: (() => void) | null = null;
	onUserPause: (() => void) | null = null;

	private deps: EngineDeps;
	private video: HTMLVideoElement | null = null;
	private Hls: HlsClass | null = null;
	private hls: Hls | null = null;
	private startAt = 0;
	private pendingResume = 0;
	private userPaused = false;
	private programmaticPauses = 0;
	private serverSeeking = false;
	private pendingSeekTime: number | null = null;
	private initPts: number | null = null;
	private calibrationTarget: number | null = null;
	private calibrationServerOffset = 0;
	private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
	private timers = new Set<ReturnType<typeof setTimeout>>();
	private startWatch: AbortController | null = null;
	private reloadedStall: string | null = null;
	private recovering = false;
	private recoveries: number[] = [];
	/** Where a lost stream was; tearing the pipeline down zeroes the element's clock. */
	private resumeAt = $state<number | null>(null);
	/** The last X-Kobbler-Error the stream answered with, until playback is healthy again. */
	private serverReason: string | null = null;
	private reusedSession: string | null = null;
	private destroyedSession: string | null = null;
	private streamStarted = false;
	private disposed = false;
	/** Counts opens, so an answer that arrives after a later one was asked for is thrown away. */
	private turn = 0;
	private detach: (() => void) | null = null;
	private rate = 1;

	constructor(deps: EngineDeps) {
		this.deps = deps;
	}

	get position(): number {
		return this.seekTarget ?? this.resumeAt ?? this.seekOffset + this.mediaTime;
	}

	get managed(): boolean {
		return this.deps.managed !== false;
	}

	get isDirect(): boolean {
		return this.session?.method === 'direct_play' && !!this.session.direct_url;
	}

	attach(video: HTMLVideoElement): () => void {
		this.detach?.();
		this.video = video;
		const on: [string, () => void][] = [
			['loadedmetadata', () => this.onLoadedMetadata()],
			['loadeddata', () => (this.waiting = false)],
			['timeupdate', () => this.onTimeUpdate()],
			['durationchange', () => this.onDurationChange()],
			['play', () => this.onPlay()],
			['playing', () => this.onPlaying()],
			['pause', () => this.onPause()],
			['waiting', () => (this.waiting = true)],
			['canplay', () => (this.waiting = false)],
			['ended', () => this.onEndedEvent()],
			['error', () => this.onVideoError()]
		];
		for (const [ev, fn] of on) video.addEventListener(ev, fn);
		this.detach = () => {
			for (const [ev, fn] of on) video.removeEventListener(ev, fn);
		};
		return () => {
			this.detach?.();
			this.detach = null;
		};
	}

	async open(start: number): Promise<void> {
		const turn = ++this.turn;
		this.startAt = start;
		if (!this.deps.live && start > 0) this.resumeAt = start;
		this.phase = 'opening';
		this.error = null;
		this.waiting = true;
		try {
			this.Hls ??= await this.deps.loadHls();
			const s = await this.deps.open({ start });
			if (this.disposed || turn !== this.turn) {
				if (this.managed) void this.deps.destroy(s.session_id).catch(() => {});
				return;
			}
			this.adopt(s, start);
		} catch (e) {
			if (this.disposed || turn !== this.turn) return;
			this.phase = 'failed';
			this.waiting = false;
			this.error = openError(e);
		}
	}

	/** Opens something else in place of what plays: another copy, or another channel. The old session
	 *  goes first, because a provider may allow only one at a time. */
	async reopen(start: number): Promise<void> {
		const old = this.session?.session_id;
		const turn = ++this.turn;
		this.stopHeartbeat();
		this.teardownPipeline();
		this.session = null;
		this.phase = 'opening';
		this.error = null;
		this.ended = false;
		this.recoveries = [];
		this.userPaused = false;
		if (!this.deps.live) this.resumeAt = start;
		if (old && this.managed) await this.deps.destroy(old).catch(() => {});
		if (!this.disposed && turn === this.turn) await this.open(start);
	}

	/** After a failed open there is no session to recover: run the open path again. */
	async retry(): Promise<void> {
		if (this.phase !== 'ready' || !this.session) return this.open(this.startAt);
		this.recovering = false;
		this.recoveries = [];
		return this.recover();
	}

	private adopt(s: PlaybackSessionResponse, start: number) {
		this.teardownPipeline();
		this.session = s;
		this.phase = 'ready';
		this.error = null;
		this.reported = false;
		this.serverReason = null;
		this.ended = false;
		this.duration = s.duration_seconds;
		this.seekOffset = s.start_time ?? 0;
		this.seekTarget = null;
		this.mediaTime = 0;
		this.bufferedEnd = 0;
		this.streamStarted = false;
		this.startHeld = false;
		const audio = startingAudio(s.method, s.audio_tracks, s.preferred_audio_stream_index);
		this.activeAudio = audio.active;
		this.pendingResume = initialSeek(s, start);
		this.init();
		this.startHeartbeat();
		this.watchStart();
		if (audio.switchTo !== null && this.managed) void this.switchAudio(audio.switchTo);
	}

	private init() {
		const v = this.video;
		const s = this.session;
		if (!v || !s) return;
		v.playbackRate = this.rate;
		if (s.method === 'direct_play' && s.direct_url) {
			v.src = s.direct_url;
			this.autoplay();
		} else if (s.playlist_url) {
			// Chromium answers "maybe" to canPlayType(mpegurl) yet cannot play
			// fMP4 HLS natively, so hls.js wins wherever it runs.
			if (this.Hls?.isSupported()) this.startHls(s.playlist_url);
			else {
				v.src = s.playlist_url;
				this.autoplay();
			}
		}
		this.generation++;
	}

	private startHls(url: string) {
		const v = this.video;
		const H = this.Hls;
		if (!v || !H) return;
		const hls = new H(hlsConfig(this.deps.live));
		this.hls = hls;
		this.watchHlsErrors(hls, url);
		hls.on(H.Events.INIT_PTS_FOUND, (_e, data: { initPTS: number; timescale: number }) => {
			if (!this.deps.live && data.timescale > 0) this.initPts = data.initPTS / data.timescale;
		});
		if (!this.deps.live) {
			// hls.js puts 0 at the first fragment's PTS, but ffmpeg lands on the
			// keyframe before what the server was asked for: recalibrate once.
			const calibrate = () => {
				hls.off(H.Events.FRAG_BUFFERED, calibrate);
				if (this.hls !== hls || !this.video) return;
				if (this.initPts !== null) {
					if (Math.abs(this.seekOffset - this.initPts) > 0.01) this.seekOffset = this.initPts;
					if (this.calibrationTarget !== null) {
						const local = this.calibrationTarget - this.initPts;
						if (local > 0.5) this.setMediaTime(local);
					}
					this.initPts = null;
				} else if (this.calibrationServerOffset > 0.5) {
					this.setMediaTime(this.calibrationServerOffset);
				}
				this.calibrationTarget = null;
				this.calibrationServerOffset = 0;
				this.seekTarget = null;
			};
			hls.on(H.Events.FRAG_BUFFERED, calibrate);
		}
		hls.on(H.Events.MANIFEST_PARSED, () => {
			if (this.hls !== hls) return;
			this.autoplay();
			if (this.pendingResume) {
				const t = this.pendingResume;
				this.pendingResume = 0;
				void this.seek(t);
			}
		});
		hls.loadSource(url);
		hls.attachMedia(v);
	}

	private watchHlsErrors(hls: Hls, url: string) {
		const H = this.Hls!;
		let mediaRecoveries = 0;
		let decodeRecoveryTried = false;
		let networkRetries = 0;
		hls.on(H.Events.ERROR, (_e, data: ErrorData) => {
			if (this.hls !== hls) return;
			const reason = serverReason(data.networkDetails);
			if (reason) this.serverReason = reason;
			if (!data.fatal || this.ended) return;
			// The API answers 500 only for a stream it has given up on; retrying cannot help.
			if ((data.response as { code?: number } | undefined)?.code === 500) {
				this.fail(reason ?? 'Playback failed on the server.');
				this.destroyHls();
				return;
			}
			if (data.type === H.ErrorTypes.MEDIA_ERROR && mediaRecoveries < MAX_MEDIA_RECOVERIES) {
				mediaRecoveries++;
				hls.recoverMediaError();
				return;
			}
			const sid = this.session?.session_id;
			if (data.type === H.ErrorTypes.MEDIA_ERROR && !decodeRecoveryTried && sid && this.managed) {
				// A browser decoder that refuses damaged frames: have the server
				// re-encode from the keyframe before the failure.
				decodeRecoveryTried = true;
				this.deps
					.decodeError(sid, this.position)
					.then((r) => {
						this.reported = true;
						if (this.hls !== hls) return;
						mediaRecoveries = 0;
						hls.loadSource(`${url}${url.includes('?') ? '&' : '?'}g=${r.seek_generation}`);
					})
					.catch(() => this.fail('Playback error. The stream cannot continue.'));
				return;
			}
			if (data.type === H.ErrorTypes.NETWORK_ERROR) {
				// An empty playlist near the end means the title is over, not broken.
				if (
					data.details === 'levelEmptyError' &&
					this.duration > 0 &&
					this.position / this.duration >= 0.9
				) {
					this.onEndedEvent();
					return;
				}
				if (networkRetries < MAX_NETWORK_RETRIES && RETRYABLE_NETWORK.has(data.details)) {
					networkRetries++;
					this.later(() => {
						if (this.hls !== hls) return;
						// Without a parsed manifest startLoad has no levels to resume.
						if (data.details === 'manifestLoadError') hls.loadSource(url);
						else hls.startLoad(-1);
					}, 2000);
					return;
				}
				void this.recover();
				return;
			}
			this.fail('Playback error. The stream cannot continue.');
		});
	}

	async seek(abs: number): Promise<void> {
		const v = this.video;
		const s = this.session;
		if (!v || !s || this.phase !== 'ready') return;
		const t = Math.max(0, this.duration > 0 ? Math.min(abs, this.duration) : abs);
		this.ended = false;
		// Until something plays, the place it was opened at would win over this one.
		this.resumeAt = null;
		this.pendingResume = 0;
		if (s.method === 'direct_play' || !s.playlist_url || !this.managed) {
			this.setMediaTime(t - (this.isDirect ? 0 : this.seekOffset));
			return;
		}
		const local = t - this.seekOffset;
		if (local >= 0 && inBuffer(v.buffered, local)) {
			this.setMediaTime(local);
			return;
		}
		this.seekTarget = t;
		if (this.serverSeeking) {
			this.pendingSeekTime = t;
			return;
		}
		await this.serverSeek(t);
	}

	private setMediaTime(local: number) {
		if (!this.video) return;
		this.video.currentTime = Math.max(0, local);
		this.mediaTime = Math.max(0, local);
	}

	private async serverSeek(t: number) {
		const v = this.video;
		const s = this.session;
		if (!v || !s?.playlist_url) return;
		this.serverSeeking = true;
		this.pendingSeekTime = null;
		this.waiting = true;
		try {
			const r = await this.deps.seek(s.session_id, t);
			if (this.disposed || this.session?.session_id !== s.session_id) return;
			this.seekOffset = r.start_time;
			this.mediaTime = 0;
			this.bufferedEnd = 0;
			// ?g= keeps the browser from replaying a cached playlist of an older generation.
			const url = `${s.playlist_url}?g=${r.seek_generation}`;
			this.destroyHls();
			v.removeAttribute('src');
			v.load();
			if (this.Hls?.isSupported()) {
				this.calibrationTarget = t;
				this.calibrationServerOffset = r.sub_segment_offset;
				this.startHls(url);
			} else {
				// Safari's own HLS reports absolute media time.
				this.seekOffset = 0;
				this.seekTarget = null;
				v.src = url;
				this.autoplay();
			}
		} catch (e) {
			this.seekTarget = null;
			this.waiting = false;
			this.error = message(e, 'Seek failed.');
		} finally {
			this.serverSeeking = false;
		}
		if (this.pendingSeekTime !== null) {
			const next = this.pendingSeekTime;
			this.pendingSeekTime = null;
			await this.seek(next);
		}
	}

	togglePlay() {
		const v = this.video;
		if (!v || this.phase !== 'ready') return;
		if (v.paused) this.play();
		else {
			this.userPaused = true;
			v.pause();
		}
	}

	play() {
		const v = this.video;
		if (!v) return;
		this.userPaused = false;
		this.startHeld = false;
		v.play().catch(() => {});
	}

	pause() {
		const v = this.video;
		if (!v || v.paused) return;
		this.userPaused = true;
		v.pause();
	}

	setRate(rate: number) {
		this.rate = rate;
		if (this.video) this.video.playbackRate = rate;
	}

	/** Switch audio (or a burned-in subtitle) by having the server restart its transcode. */
	async switchAudio(audio: number | null, burnIn?: number): Promise<void> {
		const s = this.session;
		if (!s || !this.managed) return;
		if (burnIn === undefined && (audio === null || audio === this.activeAudio)) return;
		const resume = this.position;
		this.waiting = true;
		this.error = null;
		this.teardownPipeline();
		try {
			const updated = await this.deps.switchAudio(
				s.session_id,
				audio ?? this.activeAudio ?? s.audio_tracks[0]?.stream_index ?? 0,
				resume,
				burnIn
			);
			if (this.disposed) return;
			this.session = updated;
			if (audio !== null) this.activeAudio = audio;
			this.seekOffset = updated.start_time ?? 0;
			this.mediaTime = 0;
			this.pendingResume = initialSeek(updated, resume);
			this.init();
		} catch (e) {
			this.waiting = false;
			this.error = message(e, 'Could not switch tracks.');
		}
	}

	async recover(): Promise<void> {
		if (this.recovering || this.disposed) return;
		const now = Date.now();
		this.recoveries = this.recoveries.filter((t) => now - t < RECOVERY_WINDOW_MS);
		if (this.recoveries.length >= MAX_RECOVERIES_IN_WINDOW) {
			this.fail(this.serverReason ?? 'The stream keeps failing.');
			return;
		}
		this.recoveries.push(now);
		this.recovering = true;
		this.waiting = true;
		this.error = null;
		const at = this.deps.live ? 0 : this.position;
		if (!this.deps.live) this.resumeAt = at;
		if (this.deps.live) this.userPaused = false;
		else if (!this.playing) this.userPaused = true;
		const audio = this.activeAudio;
		const previous = this.session?.session_id ?? null;
		this.teardownPipeline();
		this.stopHeartbeat();
		let reusable = !!previous && this.managed && this.reusedSession !== previous;
		let lastError: unknown = null;
		try {
			for (const delay of RECOVERY_BACKOFFS_MS) {
				if (delay > 0) await this.sleep(delay);
				if (this.disposed) return;
				if (reusable && previous) {
					const step = reconnectStep(await this.deps.status(previous));
					if (step === 'wait') {
						lastError = new Error('The server could not be reached.');
						continue;
					}
					if (step === 'reuse') {
						this.reusedSession = previous;
						this.mediaTime = 0;
						this.pendingResume = this.isDirect ? at : 0;
						this.init();
						this.startHeartbeat();
						if (!this.isDirect && !this.deps.live && at > 5) await this.seek(at);
						return;
					}
					reusable = false;
					await this.deps.destroy(previous).catch(() => {});
				}
				try {
					const fresh = await this.deps.open({ start: at, audio });
					if (this.disposed) return;
					this.adopt(fresh, at);
					return;
				} catch (e) {
					lastError = e;
					if (e instanceof OpenRefused) break;
				}
			}
			this.fail(this.serverReason ?? (lastError ? openError(lastError) : 'The stream failed.'));
		} finally {
			this.recovering = false;
		}
	}

	private fail(msg: string) {
		if (!this.deps.live) this.resumeAt ??= this.position;
		this.waiting = false;
		this.stopStartWatch();
		this.error = msg;
	}

	private autoplay() {
		const v = this.video;
		if (!v) return;
		if (this.userPaused) {
			this.pauseElement();
			this.playing = false;
			this.holdStart();
			return;
		}
		v.play().catch((e: unknown) => {
			if (e instanceof DOMException && e.name === 'NotAllowedError') this.holdStart();
		});
	}

	// Paused by the viewer or held for a gesture by the browser: not a stall.
	private holdStart() {
		this.startHeld = true;
		this.stopStartWatch();
	}

	private pauseElement() {
		const v = this.video;
		if (!v || v.paused) return;
		this.programmaticPauses++;
		v.pause();
	}

	private onLoadedMetadata() {
		const v = this.video;
		if (!v) return;
		this.videoWidth = v.videoWidth;
		this.videoHeight = v.videoHeight;
		if (this.pendingResume && this.isDirect) {
			const t = this.pendingResume;
			this.pendingResume = 0;
			this.setMediaTime(t);
		}
	}

	private onTimeUpdate() {
		const v = this.video;
		if (!v) return;
		this.mediaTime = v.currentTime;
		if (v.buffered.length > 0) this.bufferedEnd = v.buffered.end(v.buffered.length - 1);
		if (this.deps.live) this.steerLiveLatency();
	}

	private onDurationChange() {
		const v = this.video;
		// An HLS EVENT playlist grows as ffmpeg writes it; only the server's probe is the length.
		if (v && this.isDirect && Number.isFinite(v.duration) && v.duration > 0)
			this.duration = v.duration;
	}

	private onPlay() {
		this.playing = true;
		this.userPaused = false;
		this.programmaticPauses = 0;
	}

	private onPlaying() {
		this.resumeAt = null;
		this.serverReason = null;
		this.playing = true;
		this.waiting = false;
		this.error = null;
		this.streamStarted = true;
		this.stopStartWatch();
	}

	private onPause() {
		if (this.programmaticPauses > 0) this.programmaticPauses--;
		else if (!this.video?.ended) {
			this.userPaused = true;
			this.onUserPause?.();
		}
		this.playing = false;
	}

	private onEndedEvent() {
		if (this.deps.live) {
			void this.recover();
			return;
		}
		this.pauseElement();
		this.waiting = false;
		this.playing = false;
		this.ended = true;
		this.onEnded?.();
	}

	private onVideoError() {
		const err = this.video?.error;
		if (!err || err.code === 1) return;
		// hls.js recovers its own media errors; the element reports them first.
		if (!this.isDirect) return;
		void this.recover();
	}

	private steerLiveLatency() {
		const v = this.video;
		const hls = this.hls;
		if (!v || !hls || v.paused) return;
		const details = hls.latestLevelDetails;
		if (!details?.live) return;
		const latency = hls.latency;
		const rate = liveSyncRate({
			latency: latency > 0 ? latency : null,
			targetLatency: liveTargetLatency(
				LIVE_SYNC_DURATION_S,
				details.totalduration,
				details.targetduration
			),
			targetDurationS: details.targetduration,
			currentRate: v.playbackRate
		});
		if (rate !== v.playbackRate) v.playbackRate = rate;
	}

	private startHeartbeat() {
		this.stopHeartbeat();
		if (!this.managed) return;
		this.heartbeatTimer = setInterval(async () => {
			const sid = this.session?.session_id;
			if (this.recovering || !sid) return;
			const alive = await this.deps.heartbeat(sid);
			if (!alive && !this.recovering && !this.disposed) void this.recover();
		}, HEARTBEAT_MS);
	}

	private stopHeartbeat() {
		if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
		this.heartbeatTimer = null;
	}

	private watchStart() {
		this.stopStartWatch();
		const s = this.session;
		if (this.deps.live || !this.managed || !s || this.streamStarted || this.startHeld) return;
		const watch = new AbortController();
		this.startWatch = watch;
		const sid = s.session_id;
		void superviseStart({
			method: s.method,
			signal: watch.signal,
			getStatus: () => this.deps.status(sid),
			onProgress: (line) => {
				if (!watch.signal.aborted) this.startNote = line;
			}
		}).then((outcome) => {
			if (watch.signal.aborted || outcome.kind === 'aborted' || this.disposed) return;
			// Stalled while the source stayed healthy points at this player's
			// connection: reopen the same session once.
			if (outcome.kind === 'stalled' && outcome.sourceHealthy && this.reloadedStall !== sid) {
				this.reloadedStall = sid;
				this.teardownPipeline();
				this.init();
				this.watchStart();
				return;
			}
			this.fail("Playback didn't start.");
		});
	}

	private stopStartWatch() {
		this.startWatch?.abort();
		this.startWatch = null;
		this.startNote = null;
	}

	private destroyHls() {
		this.hls?.destroy();
		this.hls = null;
	}

	private teardownPipeline() {
		this.stopStartWatch();
		this.destroyHls();
		const v = this.video;
		if (v) {
			this.pauseElement();
			if (v.src) {
				v.removeAttribute('src');
				v.load();
			}
		}
	}

	private later(fn: () => void, ms: number) {
		const t = setTimeout(() => {
			this.timers.delete(t);
			if (!this.disposed) fn();
		}, ms);
		this.timers.add(t);
	}

	private sleep(ms: number) {
		return new Promise<void>((resolve) => this.later(resolve, ms));
	}

	/** Ends the server session; safe to call more than once. */
	async close(): Promise<void> {
		const sid = this.session?.session_id;
		if (!sid || !this.managed || this.destroyedSession === sid) return;
		this.destroyedSession = sid;
		await this.deps.destroy(sid).catch(() => {});
	}

	dispose() {
		if (this.disposed) return;
		void this.close();
		this.disposed = true;
		this.stopHeartbeat();
		for (const t of this.timers) clearTimeout(t);
		this.timers.clear();
		this.teardownPipeline();
		this.detach?.();
		this.detach = null;
		this.video = null;
	}
}
