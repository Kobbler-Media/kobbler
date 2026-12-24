import { asset } from '$app/paths';
import { toasts } from '@koblibs/ui';
import { untrack } from 'svelte';
import type { PlaybackSubtitleTrack } from '#lib/api/types.js';
import { AudioLeveller } from './audioLevel.js';
import type { PlayerEngine } from './engine.svelte.js';
import { activeTrackLoudness } from './loudness.js';
import type { CuePlacement } from './pictureCrop.js';
import { prefs } from './prefs.svelte.js';
import { SubtitleRenderer } from './subtitles.js';

async function fetchText(url: string): Promise<string> {
	const r = await fetch(url, { credentials: 'include' });
	if (!r.ok) throw new Error(`Subtitles failed to load (${r.status})`);
	return r.text();
}

const assRenderer = (video: HTMLVideoElement) => async (subUrl: string, timeOffset: number) => {
	const { default: JASSUB } = await import('jassub');
	const worker = asset('jassub/jassub-worker.js');
	const wasm = asset('jassub/jassub-worker.wasm');
	return new JASSUB({
		video,
		subUrl,
		timeOffset,
		wasmUrl: wasm,
		modernWasmUrl: wasm,
		wasmWorkerUrl: worker,
		modernWasmWorkerUrl: worker,
		availableFonts: { 'liberation sans': asset('jassub/default.woff2') }
	});
};

/** The subtitles and sound of what an engine plays. Create it while a component initialises. */
export class Tracks {
	/** The subtitle track showing. */
	active = $state<string | null>(null);
	delay = $state(0);
	private renderer = $state.raw<SubtitleRenderer | null>(null);
	private last: string | null = null;
	private chosen = false;
	private leveller = new AudioLeveller();
	private video = $state.raw<HTMLVideoElement | null>(null);

	constructor(
		private engine: PlayerEngine,
		placement: () => CuePlacement | null
	) {
		$effect(() => {
			const at = placement();
			this.renderer?.setPlacement(at);
		});
		$effect(() => {
			const offset = engine.seekOffset;
			this.renderer?.setStreamOffset(offset);
		});
		$effect(() => {
			const delay = this.delay;
			this.renderer?.setDelay(delay);
		});
		$effect(() => {
			const s = engine.session;
			if (s && this.video)
				this.leveller.apply(
					this.video,
					activeTrackLoudness(s.audio_tracks, engine.activeAudio),
					prefs.level
				);
		});
		// A rebuilt pipeline (new session, track switch, recovery) needs its subtitles again.
		$effect(() => {
			void engine.generation;
			const s = engine.session;
			if (this.renderer) untrack(() => s && this.restore(s.subtitles));
		});
	}

	get list(): PlaybackSubtitleTrack[] {
		return this.engine.session?.subtitles ?? [];
	}
	get format(): string | null {
		return this.list.find((t) => t.track_id === this.active)?.format ?? null;
	}

	attach(video: HTMLVideoElement): () => void {
		this.video = video;
		this.renderer = new SubtitleRenderer({
			video,
			fetchText,
			createAss: assRenderer(video),
			Cue: VTTCue
		});
		const resume = () => this.leveller.resume();
		video.addEventListener('play', resume);
		return () => {
			video.removeEventListener('play', resume);
			this.renderer?.destroy();
			this.leveller.dispose();
		};
	}

	select = async (id: string | null) => {
		this.chosen = true;
		const track = this.list.find((t) => t.track_id === id) ?? null;
		const before = this.list.find((t) => t.track_id === this.active);
		if (this.active) this.last = this.active;
		this.active = id;
		// Picture subtitles are burned in by the server: that is a transcode restart.
		if (track?.requires_transcode || before?.requires_transcode) {
			await this.engine.switchAudio(null, track?.requires_transcode ? track.stream_index : -1);
			return;
		}
		await this.show(track);
	};

	toggle() {
		if (this.active) return this.select(null);
		const first = this.list.find((t) => t.format !== 'burn_in')?.track_id ?? null;
		return this.select(this.last ?? first);
	}

	/** Subtitles just fetched for this video. */
	add(track: PlaybackSubtitleTrack) {
		const s = this.engine.session;
		if (!s) return;
		s.subtitles = [...s.subtitles, track];
		void this.select(track.track_id);
	}

	private restore(list: PlaybackSubtitleTrack[]) {
		if (this.active === null && !this.chosen)
			this.active = list.find((t) => t.is_default && t.format !== 'burn_in')?.track_id ?? null;
		else if (!list.some((t) => t.track_id === this.active)) this.active = null;
		void this.show(list.find((t) => t.track_id === this.active) ?? null);
	}

	private async show(track: PlaybackSubtitleTrack | null) {
		try {
			await this.renderer?.select(track && !track.requires_transcode ? track : null);
		} catch (e) {
			toasts.error('Could not load those subtitles', e);
		}
	}
}
