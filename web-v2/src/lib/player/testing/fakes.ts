import type { PlaybackSessionResponse } from '#lib/api/types.js';
import type { SessionStatusResult } from '#lib/api/playback.js';
import type { EngineDeps, HlsClass } from '../engine.svelte.js';

/** Enough of an HTMLVideoElement for the engine: events, src, clock, play/pause. */
export class FakeVideo extends EventTarget {
	src = '';
	currentTime = 0;
	duration = NaN;
	paused = true;
	ended = false;
	muted = false;
	volume = 1;
	playbackRate = 1;
	readyState = 0;
	videoWidth = 640;
	videoHeight = 360;
	error: { code: number; message: string } | null = null;
	ranges: [number, number][] = [];
	textTracks: FakeTextTrack[] = [];
	playCalls = 0;

	get buffered() {
		const r = this.ranges;
		return { length: r.length, start: (i: number) => r[i][0], end: (i: number) => r[i][1] };
	}
	play() {
		this.playCalls++;
		this.paused = false;
		this.fire('play');
		return Promise.resolve();
	}
	pause() {
		if (this.paused) return;
		this.paused = true;
		this.fire('pause');
	}
	/** The load algorithm resets the clock and reports it, as a browser does. */
	load() {
		if (this.currentTime === 0) return;
		this.currentTime = 0;
		this.fire('timeupdate');
	}
	removeAttribute(name: string) {
		if (name === 'src') this.src = '';
	}
	setAttribute() {}
	canPlayType() {
		return '';
	}
	addTextTrack(kind: string, label: string) {
		const t = new FakeTextTrack(kind, label);
		this.textTracks.push(t);
		return t;
	}
	fire(type: string) {
		this.dispatchEvent(new Event(type));
	}
}

export class FakeTextTrack {
	mode: 'disabled' | 'hidden' | 'showing' = 'disabled';
	cues: { startTime: number; endTime: number; text: string }[] = [];
	constructor(
		public kind: string,
		public label: string
	) {}
	addCue(c: { startTime: number; endTime: number; text: string }) {
		this.cues.push(c);
	}
	removeCue(c: unknown) {
		this.cues = this.cues.filter((x) => x !== c);
	}
}

type Handler = (event: string, data: unknown) => void;

/** hls.js stand-in: records sources and lets a test emit its events. */
export function fakeHlsClass() {
	const instances: FakeHls[] = [];
	class FakeHls {
		static Events = {
			ERROR: 'hlsError',
			MANIFEST_PARSED: 'hlsManifestParsed',
			FRAG_BUFFERED: 'hlsFragBuffered',
			INIT_PTS_FOUND: 'hlsInitPtsFound'
		};
		static ErrorTypes = {
			NETWORK_ERROR: 'networkError',
			MEDIA_ERROR: 'mediaError',
			OTHER_ERROR: 'otherError'
		};
		static isSupported() {
			return true;
		}
		handlers = new Map<string, Set<Handler>>();
		sources: string[] = [];
		media: unknown = null;
		destroyed = false;
		recoveries = 0;
		latency = 0;
		latestLevelDetails = null;
		constructor(public config: Record<string, unknown>) {
			instances.push(this);
		}
		on(ev: string, fn: Handler) {
			if (!this.handlers.has(ev)) this.handlers.set(ev, new Set());
			this.handlers.get(ev)!.add(fn);
		}
		off(ev: string, fn: Handler) {
			this.handlers.get(ev)?.delete(fn);
		}
		emit(ev: string, data: unknown = {}) {
			for (const fn of [...(this.handlers.get(ev) ?? [])]) fn(ev, data);
		}
		loadSource(url: string) {
			this.sources.push(url);
		}
		attachMedia(m: unknown) {
			this.media = m;
			if (m instanceof FakeVideo) m.src = 'blob:mse';
		}
		startLoad() {}
		recoverMediaError() {
			this.recoveries++;
		}
		/** Like hls.js, detaching drops the MediaSource and reloads the element. */
		destroy() {
			this.destroyed = true;
			if (this.media instanceof FakeVideo && this.media.src === 'blob:mse') {
				this.media.removeAttribute('src');
				this.media.load();
			}
		}
	}
	return { Hls: FakeHls as unknown as HlsClass & typeof FakeHls, instances };
}

export function session(over: Partial<PlaybackSessionResponse> = {}): PlaybackSessionResponse {
	return {
		session_id: 's1',
		method: 'direct_play',
		playlist_url: null,
		direct_url: '/api/v1/admin/playback/sessions/s1/direct',
		duration_seconds: 1800,
		subtitles: [],
		audio_tracks: [],
		...over
	};
}

export function hlsSession(over: Partial<PlaybackSessionResponse> = {}): PlaybackSessionResponse {
	return session({
		method: 'remux',
		direct_url: null,
		playlist_url: '/api/v1/admin/playback/sessions/s1/master.m3u8',
		...over
	});
}

export function deps(over: Partial<EngineDeps> & { hls?: HlsClass | null } = {}): EngineDeps {
	const status: SessionStatusResult = { kind: 'missing' };
	return {
		open: async () => session(),
		seek: async (_sid, t) => ({
			seek_generation: 1,
			from_cache: false,
			start_time: t,
			sub_segment_offset: 0
		}),
		switchAudio: async () => session(),
		destroy: async () => {},
		heartbeat: async () => true,
		status: async () => status,
		decodeError: async () => ({ seek_generation: 2, start_time: 0, force_video_transcode: true }),
		loadHls: async () => over.hls ?? null,
		live: false,
		managed: true,
		...over
	};
}

export const flush = () => new Promise((r) => setTimeout(r, 0));
