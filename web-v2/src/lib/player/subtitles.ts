import type { PlaybackSubtitleTrack } from '#lib/api/types.js';
import { placeCues, type CuePlacement } from './pictureCrop.js';
import { parseVtt, type VttCue } from './vtt.js';

export interface AssRenderer {
	timeOffset: number;
	destroy: () => unknown;
}

export interface SubtitleDeps {
	video: HTMLVideoElement;
	fetchText: (url: string) => Promise<string>;
	createAss: (url: string, timeOffset: number) => Promise<AssRenderer>;
	Cue: new (start: number, end: number, text: string) => TextTrackCue;
}

/**
 * Draws the chosen subtitle track over the video: VTT through one reused
 * TextTrack (there is no removeTrack), ASS through jassub. Every select bumps
 * a generation, so a fetch that lands after a newer choice is dropped.
 */
export class SubtitleRenderer {
	private deps: SubtitleDeps;
	private gen = 0;
	private textTrack: TextTrack | null = null;
	private cues: VttCue[] = [];
	private ass: AssRenderer | null = null;
	private streamOffset = 0;
	private delay = 0;
	private placement: CuePlacement | null = null;

	constructor(deps: SubtitleDeps) {
		this.deps = deps;
	}

	async select(track: PlaybackSubtitleTrack | null): Promise<void> {
		const gen = ++this.gen;
		this.clear();
		if (!track?.url || track.format === 'burn_in') return;
		try {
			if (track.format === 'ass') {
				const ass = await this.deps.createAss(track.url, this.assOffset());
				if (gen !== this.gen) {
					ass.destroy();
					return;
				}
				this.ass = ass;
				ass.timeOffset = this.assOffset();
				return;
			}
			const text = await this.deps.fetchText(track.url);
			if (gen !== this.gen) return;
			this.cues = parseVtt(text);
			this.rebuild();
		} catch (e) {
			if (gen === this.gen) throw e;
		}
	}

	/** The HLS timeline starts where the transcode did; cues are on the file's. */
	setStreamOffset(seconds: number) {
		if (seconds === this.streamOffset) return;
		this.streamOffset = seconds;
		this.retime();
	}

	/** Positive delays the subtitles. */
	setDelay(seconds: number) {
		if (seconds === this.delay) return;
		this.delay = seconds;
		this.retime();
	}

	setPlacement(p: CuePlacement | null) {
		this.placement = p;
		if (this.textTrack && this.cues.length) placeCues(this.textTrack, p);
	}

	destroy() {
		this.gen++;
		this.clear();
	}

	private assOffset() {
		return this.streamOffset - this.delay;
	}

	private retime() {
		if (this.ass) this.ass.timeOffset = this.assOffset();
		if (this.cues.length) this.rebuild();
	}

	private clear() {
		this.ass?.destroy();
		this.ass = null;
		this.cues = [];
		if (this.textTrack) {
			this.textTrack.mode = 'disabled';
			this.removeCues(this.textTrack);
		}
	}

	private removeCues(t: TextTrack) {
		for (const c of Array.from(t.cues ?? [])) t.removeCue(c);
	}

	private rebuild() {
		const t = (this.textTrack ??= this.deps.video.addTextTrack('subtitles', 'kobbler-subs', 'und'));
		this.removeCues(t);
		const shift = this.delay - this.streamOffset;
		for (const c of this.cues) {
			const end = c.end + shift;
			if (end > 0) t.addCue(new this.deps.Cue(Math.max(0, c.start + shift), end, c.text));
		}
		placeCues(t, this.placement);
		t.mode = 'showing';
	}
}
