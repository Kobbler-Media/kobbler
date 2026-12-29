import { untrack } from 'svelte';
import type { SkipSegment } from '#lib/api/types.js';
import { Countdown } from './countdown.svelte.js';
import { stoppedEarly } from './resume.js';

export const RESUME_SECONDS = 5;

interface Opened {
	saved: Parameters<typeof stoppedEarly>[0];
	playing: () => boolean;
	segments: () => SkipSegment[];
	duration: () => number;
	go: (seconds: number) => void;
}

/** Opened at the top although it was not quite finished: offers the place it stopped at, once.
 *  Create it while a component initialises. */
export class ResumeOffer {
	at = $state<number | null>(null);
	readonly count = new Countdown();
	private asked = false;

	constructor(private o: Opened) {
		$effect(() => {
			if (this.asked || !o.playing() || o.duration() <= 0) return;
			untrack(() => {
				this.asked = true;
				this.at = stoppedEarly(o.saved, o.segments(), o.duration());
				if (this.at !== null) this.count.start(RESUME_SECONDS, () => this.take());
			});
		});
	}

	take() {
		const at = this.at;
		this.close();
		if (at !== null) this.o.go(at);
	}

	close() {
		this.count.stop();
		this.at = null;
	}
}
