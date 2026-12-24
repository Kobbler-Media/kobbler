import * as api from '#lib/api/index.js';
import type { LivetvRecording, LivetvSession } from '#lib/api/types.js';
import { loadHls } from '#lib/player/loadHls.js';
import { off, on } from '#lib/state/events.svelte.js';
import type { LiveFeed } from './feed.js';
import { Latest } from './latest.js';
import { createLiveHls, type LiveHls } from './liveHls.js';
import { playNative } from './nativeStream.js';
import { clampSeek } from './timeshift.js';
import { TunerSession } from './tunerSession.svelte.js';

const SAMPLE_MS = 500;
const BEAT_MS = 15_000;
const POLL_MS = 10_000;

/** An antenna channel: one tuner lease, and the buffer behind it that can be rewound. */
export class TunerFeed implements LiveFeed {
	readonly source = 'tuner';
	readonly tuner = new TunerSession({
		create: (id) =>
			api.createLivetvSession({ channel_id: id, capabilities: api.detectCapabilities() }),
		switchTo: api.switchLivetvSessionChannel,
		destroy: api.destroyLivetvSession,
		heartbeat: api.heartbeatLivetvSession,
		buffer: api.getLivetvSessionBuffer,
		record: api.recordLivetvSession,
		stop: api.stopLivetvRecording,
		watchEvent: api.postLivetvWatchEvent,
		now: () => Date.now()
	});

	id = $state('');
	playing = $state(false);
	stalled = $state(false);
	onleaving: (() => void) | null = null;

	/** The element has a picture, of whichever channel it was given last. */
	private up = $state(false);
	readonly picture = $derived(this.up && this.tuner.session?.channel_id === this.id);
	private fatal = $state<string | null>(null);
	private playhead = $state(0);
	private availableStart = $state(0);
	private liveEdge = $state(0);
	private video: HTMLVideoElement | null = null;
	private hls: LiveHls | null = null;
	private stopNative: (() => void) | null = null;
	private changes = new Latest<string>((id) => this.change(id));

	private readonly began = $derived(
		this.tuner.session ? Date.parse(this.tuner.session.buffer_start_time) : 0
	);
	readonly at = $derived(
		this.began && this.liveEdge > 0
			? {
					shown: this.clock(this.playhead),
					live: this.clock(this.liveEdge),
					from: this.clock(this.availableStart)
				}
			: null
	);
	readonly error = $derived(this.fatal ?? this.tuner.error);

	get busy() {
		return this.tuner.busy;
	}
	get held() {
		return this.tuner.preempted;
	}
	get facts(): [string, string | null | undefined][] {
		const s = this.tuner.session;
		return [
			['session', s?.session_id.slice(0, 8)],
			['method', s?.method],
			['video', s && [s.video_codec, s.height && `${s.height}p`].filter(Boolean).join(' ')],
			['tuners', s && `${s.tuners_in_use} of ${s.tuner_count} in use`],
			['error', this.error]
		];
	}

	private clock(seconds: number): number {
		return this.began + seconds * 1000;
	}

	attach(video: HTMLVideoElement): () => void {
		this.video = video;
		const listeners: [string, () => void][] = [
			['play', () => (this.playing = true)],
			['pause', () => (this.playing = false)],
			['timeupdate', () => this.sample()],
			['waiting', () => (this.stalled = true)],
			['playing', () => (this.stalled = false)],
			['loadeddata', () => (this.up = true)]
		];
		for (const [ev, fn] of listeners) video.addEventListener(ev, fn);
		const timers = [
			setInterval(() => {
				this.sample();
				if (this.playing) this.tuner.played(SAMPLE_MS / 1000);
			}, SAMPLE_MS),
			setInterval(() => void this.tuner.beat(this.playhead), BEAT_MS),
			setInterval(() => void this.tuner.poll(), POLL_MS)
		];
		const onRecording = on('livetv_recording_updated', (d: unknown) => {
			const p = d as { recording_id?: string; status?: LivetvRecording['status'] } | null;
			if (p?.recording_id && p.status) this.tuner.recordingChanged(p.recording_id, p.status);
		});
		const bye = () => this.tuner.close();
		window.addEventListener('pagehide', bye);
		return () => {
			for (const [ev, fn] of listeners) video.removeEventListener(ev, fn);
			for (const t of timers) clearInterval(t);
			off('livetv_recording_updated', onRecording);
			window.removeEventListener('pagehide', bye);
			this.stopNative?.();
			this.hls?.destroy();
			this.hls = null;
			this.video = null;
			this.tuner.close();
		};
	}

	tune(id: string): Promise<void> {
		this.id = id;
		return this.changes.ask(id);
	}

	private async change(id: string) {
		this.fatal = null;
		this.tuner.error = null;
		try {
			const s = this.tuner.session;
			const next = s ? await this.tuner.switchTo(id) : await this.tuner.open(id);
			if (next) await this.show(next);
		} catch (e) {
			this.fatal = (e as Error).message;
		}
	}

	async retry() {
		if (this.tuner.session && this.tuner.session.channel_id !== this.id) return this.tune(this.id);
		this.fatal = null;
		const next = await this.tuner.retune();
		if (next) await this.show(next);
	}

	stay(): string | null {
		const s = this.tuner.session;
		if (!s || s.channel_id === this.id || !this.video?.currentSrc) return null;
		this.fatal = null;
		this.tuner.busy = false;
		this.id = s.channel_id;
		return s.channel_id;
	}

	/** A clock time in the seconds the preview pictures are filed under. */
	second(t: number): number {
		return (t - this.began) / 1000;
	}

	toggle() {
		const v = this.video;
		if (!v) return;
		if (v.paused) void v.play().catch(() => {});
		else v.pause();
	}

	seek(t: number) {
		const v = this.video;
		if (!v || !this.began) return;
		const to = clampSeek((t - this.began) / 1000, this.availableStart, this.liveEdge);
		v.currentTime = to;
		this.playhead = to;
	}

	goLive() {
		if (this.held) return;
		this.sample();
		if (this.at) this.seek(this.at.live);
		if (this.video?.paused) this.toggle();
	}

	private sample() {
		const v = this.video;
		// Until its picture is up the element still reports the channel before this one.
		if (!v || !this.picture) return;
		const r = v.seekable;
		if (r.length > 0) {
			this.availableStart = r.start(0);
			this.liveEdge = Math.max(r.end(r.length - 1), this.availableStart);
		}
		this.playhead = v.currentTime;
	}

	private async show(s: LivetvSession) {
		const v = this.video;
		if (!v) return;
		this.onleaving?.();
		this.up = false;
		this.stopNative?.();
		this.stopNative = null;
		this.playhead = this.availableStart = this.liveEdge = 0;
		// The element only knows that nothing came; the server knows whether every tuner was taken.
		const fail = (m: string) => {
			this.fatal = m;
			void this.tuner.poll();
		};
		if (s.playlist_url) {
			const Ctor = await loadHls();
			if (this.video !== v) return;
			if (Ctor.isSupported()) {
				this.hls ??= createLiveHls(Ctor, v, fail);
				this.hls.load(s.playlist_url);
			} else if (v.canPlayType('application/vnd.apple.mpegurl')) {
				this.stopNative = playNative(v, s.playlist_url, fail);
			} else fail('This browser cannot play the tuner stream.');
		} else if (s.direct_url) this.stopNative = playNative(v, s.direct_url, fail);
		else fail('The tuner sent back no stream for this channel.');
	}
}
