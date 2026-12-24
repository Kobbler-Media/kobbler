import { untrack } from 'svelte';
import * as api from '#lib/api/index.js';
import type { WatchProgress } from '#lib/api/types.js';
import { off, offReconnect, on, onReconnect } from '#lib/state/events.svelte.js';
import { Countdown } from './countdown.svelte.js';
import { judgeHandoff, STAY_SECONDS } from './handoff.js';

interface Here {
	target: 'movie' | 'episode' | null;
	id: string;
	playing: () => boolean;
	position: () => number;
	/** While an offer is open the place here may be the stale one, so it is not saved. */
	suspend: (on: boolean) => void;
}

/** Paused here and carried on elsewhere (crates/app/src/watch_handoff.rs): offers to follow rather
 *  than save a stale position over it. Create it while a component initialises. */
export class HandoffOffer {
	offer = $state.raw<WatchProgress | null>(null);
	readonly stay = new Countdown();
	private scope: string | null = null;
	private since = 0;

	constructor(private here: Here) {
		// Pressing play past an open offer is a soft "stay": it lingers long enough to change course.
		$effect(() => {
			if (!here.playing() || !this.offer) return;
			untrack(() => this.stay.left === null && this.stay.start(STAY_SECONDS, () => this.close()));
		});
	}

	listen(): () => void {
		const onProgress = (p: WatchProgress) => this.consider(p);
		const onBack = () => void this.sync(false);
		on('watch_progress', onProgress);
		onReconnect(onBack);
		void this.sync(true);
		return () => {
			off('watch_progress', onProgress);
			offReconnect(onBack);
			this.stay.stop();
		};
	}

	/** Stays here. */
	close() {
		this.stay.stop();
		if (!this.offer) return;
		this.since = Math.max(this.since, Date.parse(this.offer.saved_at));
		this.offer = null;
		this.here.suspend(false);
	}

	private consider(p: WatchProgress) {
		if (this.offer) return;
		const verdict = judgeHandoff(p, {
			scopeId: this.scope,
			clientId: api.playbackClientId(),
			since: this.since,
			playing: this.here.playing(),
			mediaId: this.here.id,
			position: this.here.position()
		});
		if (verdict === 'absorb') this.since = Date.parse(p.saved_at);
		if (verdict !== 'offer') return;
		this.offer = p;
		this.here.suspend(true);
	}

	private async sync(baseline: boolean) {
		if (!this.here.target) return;
		try {
			const r = await api.getPlaybackHandoff(this.here.target, this.here.id);
			this.scope = r.scope_id;
			if (!r.latest) return;
			if (baseline) this.since = Math.max(this.since, Date.parse(r.latest.saved_at));
			else this.consider(r.latest);
		} catch {
			// Advisory: without it this player simply never offers.
		}
	}
}
