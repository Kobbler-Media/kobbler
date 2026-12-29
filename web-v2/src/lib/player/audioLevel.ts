import type { PlaybackLoudness } from '#lib/api/types.js';
import { levellingGain } from './loudness.js';

interface Sound {
	ctx: AudioContext;
	gain: GainNode;
}

// An element's audio can be captured only once and stays routed through the graph for good, so
// the graph belongs to the element and not to any one title played on it.
const sounds = new WeakMap<HTMLVideoElement, Sound>();

function capture(video: HTMLVideoElement): Sound | null {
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
		const sound = { ctx, gain };
		sounds.set(video, sound);
		return sound;
	} catch {
		return null;
	}
}

/**
 * Evens out loudness between titles with a Web Audio gain and a brick-wall
 * limiter, so a quiet master raised several dB cannot clip.
 */
export function levelSound(video: HTMLVideoElement, loudness: PlaybackLoudness, enabled: boolean) {
	const known = loudness.lufs != null;
	const sound = sounds.get(video) ?? (known ? capture(video) : null);
	if (sound) sound.gain.gain.value = known && enabled ? levellingGain(loudness) : 1;
}

export function resumeSound(video: HTMLVideoElement) {
	const ctx = sounds.get(video)?.ctx;
	if (ctx?.state === 'suspended') void ctx.resume();
}

/** The element is done with: it can make no sound after this. */
export function closeSound(video: HTMLVideoElement) {
	void sounds.get(video)?.ctx.close();
	sounds.delete(video);
}
