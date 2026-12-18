import type { AspectMode } from './pictureCrop.js';

function read(key: string): string | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
	} catch {
		return null;
	}
}
function store(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	} catch {
		// private mode: the choice just doesn't stick
	}
}
const num = (v: string | null, fallback: number, min: number, max: number) => {
	const n = v === null ? NaN : Number(v);
	return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Viewer choices that outlive one title. Keys are shared with web v1. */
class PlayerPrefs {
	aspect = $state<AspectMode>(
		((v) => (v === 'fit' || v === 'fill' ? v : 'auto'))(read('kobbler-video-aspect-mode'))
	);
	trimBars = $state(read('video:trimBlackBars') === 'true');
	rate = $state(num(read('video:playbackSpeed'), 1, 0.25, 3));
	level = $state(read('video:normalizeVolume') !== 'false');
	volume = $state(num(read('video:volume'), 1, 0, 1));
	muted = $state(false);

	cycleAspect() {
		const order: AspectMode[] = ['auto', 'fit', 'fill'];
		this.aspect = order[(order.indexOf(this.aspect) + 1) % order.length];
		store('kobbler-video-aspect-mode', this.aspect);
	}
	setTrimBars(on: boolean) {
		this.trimBars = on;
		store('video:trimBlackBars', String(on));
	}
	setRate(rate: number) {
		this.rate = rate;
		store('video:playbackSpeed', String(rate));
	}
	setLevel(on: boolean) {
		this.level = on;
		store('video:normalizeVolume', String(on));
	}
	setVolume(v: number) {
		this.volume = Math.min(1, Math.max(0, v));
		if (this.volume > 0) this.muted = false;
		store('video:volume', String(this.volume));
	}
}

export const prefs = new PlayerPrefs();

export const ASPECT_LABELS: Record<AspectMode, string> = {
	auto: 'Aspect: auto',
	fit: 'Aspect: fit',
	fill: 'Aspect: fill'
};
