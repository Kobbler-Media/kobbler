import type { Offer } from './prompt.js';

const FADE_MS = 10_000;

interface Showing {
	controls: boolean;
	playing: boolean;
}

/** One prompt at a time: it fades, comes back with the controls, and counts down only while nobody
 *  has touched anything. */
export class PromptState {
	offer = $state.raw<Offer | null>(null);
	faded = $state(false);
	countdown = $state<number | null>(null);
	/** "Skipped 4 min of ads", with the way back. */
	note = $state.raw<{ text: string; back: number } | null>(null);

	private dismissed: string | null = null;
	/** The controls were opened over this offer, so it no longer acts by itself. */
	private held = false;
	private seen: string | null = null;
	private fade: ReturnType<typeof setTimeout> | null = null;
	private count: ReturnType<typeof setInterval> | null = null;
	private noteTimer: ReturnType<typeof setTimeout> | null = null;

	constructor(private onNext: () => void) {}

	/** Call whenever the offer or what is on screen changes. */
	update(offer: Offer | null, { controls, playing }: Showing) {
		if ((offer?.id ?? null) !== this.seen) {
			this.seen = offer?.id ?? null;
			this.dismissed = null;
			this.held = false;
			this.faded = false;
			this.disarm();
		}
		this.offer = offer && offer.id !== this.dismissed ? offer : null;
		if (!this.offer) return this.disarm();
		if (controls) {
			this.held = true;
			this.faded = false;
			return this.disarm();
		}
		// At the end of the file nothing plays, so there the count needs no picture.
		const atEnd = this.offer.kind === 'next' && this.offer.atEnd;
		if (this.offer.kind === 'next' && this.offer.seconds === null) return this.disarm();
		if (this.offer.kind === 'next' && !this.held && (playing || atEnd)) this.startCount();
		else if (!this.fade && !this.faded && !this.count) {
			this.fade = setTimeout(() => (this.faded = true), FADE_MS);
		}
	}

	dismiss() {
		if (!this.offer) return;
		this.dismissed = this.offer.id;
		this.offer = null;
		this.disarm();
	}

	/** A part jumped over or gone back into is not offered again until it is left. */
	settle(id: string) {
		this.seen = id;
		this.dismissed = id;
		this.offer = null;
		this.disarm();
	}

	say(text: string, back: number) {
		this.clearNote();
		this.note = { text, back };
		this.noteTimer = setTimeout(() => (this.note = null), FADE_MS);
	}

	clearNote() {
		if (this.noteTimer) clearTimeout(this.noteTimer);
		this.noteTimer = null;
		this.note = null;
	}

	stop() {
		this.disarm();
		this.clearNote();
	}

	private startCount() {
		if (this.count || this.offer?.kind !== 'next') return;
		this.countdown = this.offer.seconds;
		this.count = setInterval(() => {
			this.countdown = (this.countdown ?? 1) - 1;
			if (this.countdown > 0) return;
			this.disarm();
			this.onNext();
		}, 1000);
	}

	private disarm() {
		if (this.fade) clearTimeout(this.fade);
		if (this.count) clearInterval(this.count);
		this.fade = this.count = null;
		this.countdown = null;
	}
}
