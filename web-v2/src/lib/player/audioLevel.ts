import type { PlaybackLoudness } from '#lib/api/types.js';
import { levellingGain } from './loudness.js';

/**
 * Evens out loudness between titles with a Web Audio gain and a brick-wall
 * limiter, so a quiet master raised several dB cannot clip. The element's
 * audio is routed through the graph for good once captured, so one leveller
 * lives as long as its <video>.
 */
export class AudioLeveller {
	private ctx: AudioContext | null = null;
	private gain: GainNode | null = null;

	apply(video: HTMLVideoElement, loudness: PlaybackLoudness, enabled: boolean) {
		if (loudness.lufs == null) {
			if (this.gain) this.gain.gain.value = 1;
			return;
		}
		if (!this.gain) {
			try {
				const ctx = new AudioContext();
				const source = ctx.createMediaElementSource(video);
				const gain = ctx.createGain();
				const limiter = ctx.createDynamicsCompressor();
				limiter.threshold.value = -1;
				limiter.knee.value = 0;
				limiter.ratio.value = 20;
				limiter.attack.value = 0.001;
				limiter.release.value = 0.05;
				source.connect(gain);
				gain.connect(limiter);
				limiter.connect(ctx.destination);
				this.ctx = ctx;
				this.gain = gain;
			} catch {
				return;
			}
		}
		this.gain.gain.value = enabled ? levellingGain(loudness) : 1;
	}

	resume() {
		if (this.ctx?.state === 'suspended') void this.ctx.resume();
	}

	dispose() {
		void this.ctx?.close();
		this.ctx = null;
		this.gain = null;
	}
}
