import {
	getAudioPosition,
	getAudioStreamUrl,
	getBookChapters,
	saveAudioPosition,
	type AudioPosition
} from '#lib/api/audiobooks.js';
import type { PlaybackLoudness, UnifiedChapter } from '#lib/api/types.js';
import { applyNightMode, graphFor, rms, type AudioGraph } from '#lib/audiobook/graph.js';
import { levellingGain, resumeRewind } from '#lib/audiobook/loudness.js';
import {
	chapterAt,
	chapterSources,
	chaptersFrom,
	fileOffsets,
	locate,
	progressPercent,
	totalOf
} from '#lib/audiobook/timeline.js';

export interface PlayerBook {
	id: string;
	title: string;
	author: string | null;
	narrator: string | null;
	cover: string | null;
}

export interface PlayerFile extends PlaybackLoudness {
	id: string;
	duration: number;
	intro_end_seconds?: number | null;
	outro_start_seconds?: number | null;
}

export interface AudioDeps {
	createElement(): HTMLAudioElement;
	createContext(): AudioContext | null;
	streamUrl(bookId: string, fileId: string): string;
	getChapters(bookId: string): Promise<UnifiedChapter[]>;
	getPosition(bookId: string): Promise<AudioPosition | null>;
	savePosition(bookId: string, body: AudioPosition, keepalive: boolean): Promise<void>;
}

/** Another device playing the loaded book. While one is set the element here stays paused. */
export interface AwayOutput {
	play(): void;
	pause(): void;
	seek(index: number, seconds: number): void;
	setRate(rate: number): void;
	stop(): void;
}

export type SleepMode = 'off' | '15' | '30' | '45' | '60' | 'chapter' | 'idle';

export const SPEEDS = [0.75, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const SAVE_EVERY_MS = 15_000;
const SILENCE_RMS = 0.005;
const SILENCE_MS = 700;
const SILENCE_RATE = 2;
const REARM_MS = 250;

class Prefs {
	skipSilence = $state(false);
	normalize = $state(true);
	nightMode = $state(false);
	idleMinutes = $state(10);
}

function stored(key: string): string | null {
	return typeof localStorage === 'undefined' ? null : localStorage.getItem('kob-audio:' + key);
}
function store(key: string, value: string) {
	if (typeof localStorage !== 'undefined') localStorage.setItem('kob-audio:' + key, value);
}

export class AudioPlayer {
	book = $state<PlayerBook | null>(null);
	files = $state<PlayerFile[]>([]);
	index = $state(0);
	time = $state(0);
	playing = $state(false);
	loading = $state(false);
	error = $state<string | null>(null);
	rate = $state(1);
	volume = $state(1);
	chapters = $state<UnifiedChapter[]>([]);
	sources = $state<string[]>([]);
	sleep = $state<SleepMode>('off');
	sleepLeft = $state(0);
	expanded = $state(false);
	away = $state.raw<AwayOutput | null>(null);
	/** Bumped after every saved position so pages showing progress can refetch. */
	savedAt = $state(0);
	prefs = new Prefs();

	#deps: AudioDeps;
	#el: HTMLAudioElement | null = null;
	#graph: AudioGraph | null = null;
	#pausedAt = 0;
	#lastSaved: { fileId: string; seconds: number } | null = null;
	#saveTimer: ReturnType<typeof setInterval> | null = null;
	#sleepTimer: ReturnType<typeof setInterval> | null = null;
	#silenceTimer: ReturnType<typeof setInterval> | null = null;
	#silenceSince: number | null = null;
	#normalUntil = 0;
	#lastInteraction = Date.now();
	#loadToken = 0;

	constructor(deps: AudioDeps) {
		this.#deps = deps;
		const skip = stored('skipSilence');
		if (skip !== null) this.prefs.skipSilence = skip === 'true';
		const norm = stored('normalize');
		if (norm !== null) this.prefs.normalize = norm === 'true';
		this.prefs.nightMode = stored('nightMode') === 'true';
		this.prefs.idleMinutes = Number(stored('idleMinutes')) || 10;
		this.rate = Number(stored('rate')) || 1;
	}

	get deps() {
		return this.#deps;
	}
	get file(): PlayerFile | null {
		return this.files[this.index] ?? null;
	}
	get durations(): number[] {
		return this.files.map((f) => f.duration);
	}
	get total(): number {
		return totalOf(this.durations);
	}
	get globalTime(): number {
		return (fileOffsets(this.durations)[this.index] ?? 0) + this.time;
	}
	get visibleChapters(): UnifiedChapter[] {
		return chaptersFrom(this.chapters, this.sources);
	}
	get chapter(): UnifiedChapter | null {
		return chapterAt(this.visibleChapters, this.file?.id ?? null, this.time);
	}
	get active(): boolean {
		return this.book !== null;
	}
	globalFor(fileId: string | null, seconds: number): number {
		const i = fileId ? this.files.findIndex((f) => f.id === fileId) : -1;
		return i < 0 ? seconds : (fileOffsets(this.durations)[i] ?? 0) + seconds;
	}

	/** Starts a book (or carries on with it if it is already loaded). */
	async load(
		book: PlayerBook,
		files: PlayerFile[],
		opts: { at?: { fileId: string; seconds: number } } = {}
	) {
		if (files.length === 0) {
			this.error = 'This audiobook has no playable files.';
			return;
		}
		if (this.book?.id === book.id && this.#el?.src) {
			if (opts.at) this.seekFile(opts.at.fileId, opts.at.seconds);
			await this.play();
			return;
		}
		const token = ++this.#loadToken;
		const away = this.away;
		this.flush(false);
		const el = this.#element();
		el.pause();
		this.book = book;
		this.files = files;
		this.index = 0;
		this.time = 0;
		this.error = null;
		this.loading = true;
		this.chapters = [];
		this.sources = [];
		this.#lastSaved = null;

		const [chapters, saved] = await Promise.all([
			this.#deps.getChapters(book.id).catch(() => [] as UnifiedChapter[]),
			opts.at ? Promise.resolve(null) : this.#deps.getPosition(book.id).catch(() => null)
		]);
		if (token !== this.#loadToken) return;
		this.chapters = chapters;
		this.sources = chapterSources(chapters).slice(0, 1);

		const start =
			opts.at ?? (saved ? { fileId: saved.file_id, seconds: saved.position_seconds } : null);
		const i = start ? files.findIndex((f) => f.id === start.fileId) : -1;
		this.#setSource(i < 0 ? 0 : i, i < 0 ? 0 : start!.seconds, false);
		if (i >= 0) this.#lastSaved = { fileId: start!.fileId, seconds: Math.floor(start!.seconds) };
		if (this.away === away) await this.play();
	}

	/** Playback returns here, paused, at the place the other device got to. */
	takeBack() {
		if (!this.away) return;
		this.away = null;
		this.playing = false;
		this.#pausedAt = Date.now();
		this.#setSource(this.index, this.time, false);
		this.flush(false);
	}

	async play() {
		const el = this.#el;
		if (!el || !this.book) return;
		if (this.away) return this.away.play();
		if (this.#pausedAt) {
			const back = resumeRewind(Date.now() - this.#pausedAt);
			if (back) el.currentTime = Math.max(0, el.currentTime - back);
			this.#pausedAt = 0;
		}
		if (el.error) this.#setSource(this.index, this.time, false);
		this.#prepareGraph();
		try {
			await el.play();
			this.error = null;
		} catch (e) {
			// Autoplay refusal is not an error: the listener just presses play.
			if (!(e instanceof DOMException && e.name === 'NotAllowedError'))
				this.error = "Couldn't start playback.";
			this.playing = false;
			this.loading = false;
		}
		if (this.#graph?.ctx.state === 'suspended') await this.#graph.ctx.resume().catch(() => {});
	}

	pause() {
		this.#pausedAt = Date.now();
		if (this.away) this.away.pause();
		else this.#el?.pause();
		this.flush(false);
	}

	toggle() {
		this.touch();
		if (this.playing) this.pause();
		else void this.play();
	}

	seekGlobal(global: number) {
		this.touch();
		const { index, local } = locate(this.durations, global);
		if (this.away) this.away.seek(index, local);
		else if (index !== this.index) this.#setSource(index, local, this.playing);
		else this.#seekLocal(local);
	}

	seekFile(fileId: string, seconds: number) {
		const i = this.files.findIndex((f) => f.id === fileId);
		if (i < 0) return;
		this.seekGlobal((fileOffsets(this.durations)[i] ?? 0) + seconds);
	}

	skip(delta: number) {
		this.seekGlobal(Math.min(this.total || Infinity, Math.max(0, this.globalTime + delta)));
	}

	setRate(rate: number) {
		this.rate = Math.max(0.5, Math.min(3, rate));
		if (this.#el) this.#el.playbackRate = this.rate;
		this.away?.setRate(this.rate);
		store('rate', String(this.rate));
	}

	setVolume(v: number) {
		this.volume = Math.max(0, Math.min(1, v));
		if (this.#el) this.#el.volume = this.volume;
	}

	setSkipSilence(on: boolean) {
		this.prefs.skipSilence = on;
		store('skipSilence', String(on));
		if (on && this.playing) this.#startSilence();
		else this.#stopSilence();
	}

	setNormalize(on: boolean) {
		this.prefs.normalize = on;
		store('normalize', String(on));
		this.#prepareGraph();
		this.#applyGain();
	}

	setNightMode(on: boolean) {
		this.prefs.nightMode = on;
		store('nightMode', String(on));
		this.#prepareGraph();
		if (this.#graph) applyNightMode(this.#graph.compressor, on);
	}

	setIdleMinutes(m: number) {
		this.prefs.idleMinutes = Math.max(1, Math.min(120, Math.round(m)));
		store('idleMinutes', String(this.prefs.idleMinutes));
	}

	setSleep(mode: SleepMode) {
		this.sleep = mode;
		this.sleepLeft = /^\d+$/.test(mode) ? Number(mode) * 60 : 0;
		this.#lastInteraction = Date.now();
		if (this.#sleepTimer) clearInterval(this.#sleepTimer);
		this.#sleepTimer = null;
		if (mode === 'off' || mode === 'chapter') return;
		this.#sleepTimer = setInterval(() => this.#sleepTick(), 1000);
	}

	setSources(sources: string[]) {
		this.sources = sources;
	}

	/** New chapters for the loaded book, after an edit or a detection job. */
	setChapters(chapters: UnifiedChapter[]) {
		this.chapters = chapters;
		const available = chapterSources(chapters);
		if (!this.sources.every((s) => available.includes(s)) || this.sources.length === 0)
			this.sources = available.slice(0, 1);
	}

	/** Any listener input; the idle sleep timer counts from the last one. */
	touch() {
		this.#lastInteraction = Date.now();
	}

	/** Ends the session; the audio element and its graph stay for the next book. */
	stop() {
		this.away?.stop();
		this.flush(false);
		this.#loadToken++;
		this.#stopSilence();
		this.setSleep('off');
		this.#stopSaving();
		if (this.#el) {
			this.#el.pause();
			// Not src = '': that resolves to the page URL and fires an error.
			this.#el.removeAttribute?.('src');
			this.#el.load?.();
		}
		this.book = null;
		this.files = [];
		this.index = 0;
		this.time = 0;
		this.playing = false;
		this.loading = false;
		this.error = null;
		this.chapters = [];
		this.expanded = false;
	}

	/** Saves the position if it moved since the last save. */
	flush(keepalive: boolean) {
		const book = this.book;
		const file = this.file;
		if (!book || !file || this.time <= 0) return;
		const seconds = Math.floor(this.time);
		if (
			this.#lastSaved &&
			this.#lastSaved.fileId === file.id &&
			Math.abs(this.#lastSaved.seconds - seconds) < 2
		)
			return;
		this.#lastSaved = { fileId: file.id, seconds };
		const body = {
			file_id: file.id,
			position_seconds: seconds,
			progress_percent: progressPercent(this.durations, this.index, seconds)
		};
		this.#deps.savePosition(book.id, body, keepalive).then(
			() => (this.savedAt = Date.now()),
			() => {
				// A failed save is retried by the next tick with the newer position.
				this.#lastSaved = null;
			}
		);
	}

	#element(): HTMLAudioElement {
		if (this.#el) return this.#el;
		const el = this.#deps.createElement();
		el.preload = 'auto';
		const sync = () => {
			if (el.src && !this.away) this.time = el.currentTime;
		};
		el.addEventListener('timeupdate', () => {
			sync();
			this.#endOfChapterCheck();
		});
		el.addEventListener('seeked', sync);
		el.addEventListener('loadedmetadata', sync);
		el.addEventListener('canplay', () => (this.loading = false));
		el.addEventListener('play', () => {
			this.playing = true;
			this.loading = false;
			this.#startSaving();
			if (this.prefs.skipSilence) this.#startSilence();
		});
		el.addEventListener('pause', () => {
			if (!this.away) this.playing = false;
			this.#stopSaving();
			this.#stopSilence();
		});
		el.addEventListener('ended', () => {
			if (this.index < this.files.length - 1) this.#setSource(this.index + 1, 0, true);
			else this.playing = false;
		});
		el.addEventListener('error', () => {
			if (!el.src || !this.book) return;
			if (this.away) return void (this.loading = false);
			this.error = "This file couldn't be played.";
			this.playing = false;
			this.loading = false;
		});
		this.#el = el;
		return el;
	}

	#setSource(index: number, seconds: number, autoplay: boolean) {
		const el = this.#element();
		const book = this.book;
		const file = this.files[index];
		if (!book || !file) return;
		if (this.#el?.src && this.index !== index) this.flush(false);
		this.index = index;
		this.loading = true;
		el.src = this.#deps.streamUrl(book.id, file.id);
		el.playbackRate = this.rate;
		el.volume = this.volume;
		// Before metadata arrives this is the default playback start position.
		el.currentTime = seconds;
		this.time = seconds;
		this.#applyGain();
		if (autoplay) void el.play().catch(() => {});
	}

	#seekLocal(seconds: number) {
		if (!this.#el) return;
		const d = this.file?.duration || this.#el.duration || 0;
		this.#el.currentTime = Math.max(0, d > 0 ? Math.min(seconds, d) : seconds);
		this.time = this.#el.currentTime;
	}

	#prepareGraph() {
		const el = this.#el;
		if (!el || this.#graph) return;
		if (!this.prefs.skipSilence && !this.prefs.normalize && !this.prefs.nightMode) return;
		try {
			this.#graph = graphFor(el, () => this.#deps.createContext());
		} catch {
			this.#graph = null;
		}
		if (!this.#graph) return;
		this.#applyGain();
		applyNightMode(this.#graph.compressor, this.prefs.nightMode);
	}

	#targetGain(): number {
		const f = this.file;
		return this.prefs.normalize && f ? levellingGain(f) : 1;
	}

	#applyGain() {
		if (this.#graph) this.#graph.gain.gain.value = this.#targetGain();
	}

	#startSaving() {
		this.#stopSaving();
		this.#saveTimer = setInterval(() => this.flush(false), SAVE_EVERY_MS);
	}

	#stopSaving() {
		if (this.#saveTimer) clearInterval(this.#saveTimer);
		this.#saveTimer = null;
	}

	#startSilence() {
		this.#stopSilence();
		this.#prepareGraph();
		const g = this.#graph;
		const el = this.#el;
		if (!g || !el) return;
		const buf = new Float32Array(g.analyser.fftSize);
		this.#silenceTimer = setInterval(() => {
			if (!this.playing) return;
			g.analyser.getFloatTimeDomainData(buf);
			const now = performance.now();
			if (rms(buf) < SILENCE_RMS) {
				if (now < this.#normalUntil) return;
				this.#silenceSince ??= now;
				if (now - this.#silenceSince > SILENCE_MS && el.playbackRate !== SILENCE_RATE)
					el.playbackRate = SILENCE_RATE;
				return;
			}
			this.#silenceSince = null;
			if (el.playbackRate === SILENCE_RATE && this.rate !== SILENCE_RATE) {
				// Duck briefly so the time-stretcher's resync doesn't click.
				const t = g.ctx.currentTime;
				const target = this.#targetGain();
				g.gain.gain.cancelScheduledValues(t);
				g.gain.gain.setValueAtTime(g.gain.gain.value, t);
				g.gain.gain.linearRampToValueAtTime(0, t + 0.015);
				g.gain.gain.linearRampToValueAtTime(target, t + 0.075);
				setTimeout(() => (el.playbackRate = this.rate), 15);
				this.#normalUntil = now + REARM_MS;
			}
		}, 50);
	}

	#stopSilence() {
		if (this.#silenceTimer) clearInterval(this.#silenceTimer);
		this.#silenceTimer = null;
		this.#silenceSince = null;
		if (this.#el && this.#el.playbackRate === SILENCE_RATE && this.rate !== SILENCE_RATE)
			this.#el.playbackRate = this.rate;
	}

	#sleepTick() {
		if (!this.playing) return;
		if (this.sleep === 'idle') {
			if (Date.now() - this.#lastInteraction >= this.prefs.idleMinutes * 60_000) this.#sleepNow();
			return;
		}
		this.sleepLeft -= 1;
		if (this.sleepLeft <= 0) this.#sleepNow();
	}

	#endOfChapterCheck() {
		if (this.sleep !== 'chapter' || !this.playing) return;
		const c = this.chapter;
		if (c && this.time >= c.end_seconds - 0.5) this.#sleepNow();
	}

	#sleepNow() {
		this.pause();
		this.setSleep('off');
	}
}

function browserDeps(): AudioDeps {
	return {
		createElement: () => new Audio(),
		createContext: () => (typeof AudioContext === 'undefined' ? null : new AudioContext()),
		streamUrl: getAudioStreamUrl,
		getChapters: getBookChapters,
		getPosition: getAudioPosition,
		savePosition: (bookId, body, keepalive) => saveAudioPosition(bookId, body, keepalive)
	};
}

export const audio = new AudioPlayer(browserDeps());

if (typeof window !== 'undefined') {
	window.addEventListener('pagehide', () => audio.flush(true));
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'hidden') audio.flush(true);
	});
}
