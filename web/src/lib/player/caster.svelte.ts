import { toasts } from '@koblibs/ui';
import { untrack } from 'svelte';
import { castState } from '#lib/cast/state.svelte.js';
import { auth } from '#lib/state/auth.svelte.js';
import { castTo } from './castBridge.js';
import type { PlayerEngine } from './engine.svelte.js';

type What = Omit<Parameters<typeof castTo>[0], 'engine'>;

/** Hands what an engine plays to a receiver as soon as one is connected. Create it while a
 *  component initialises. */
export class Caster {
	/** The receiver plays from this engine's own session, so the engine outlives its player. */
	kept = false;
	private going = false;

	constructor(
		private engine: PlayerEngine,
		private what: () => What,
		private onhanded: () => void
	) {
		void castState.init(auth.me?.cast_receiver_app_id);
		$effect(() => {
			const ready = castState.connected && engine.phase === 'ready' && !engine.error;
			if (ready) untrack(() => void this.hand());
		});
	}

	private async hand() {
		if (this.going) return;
		this.going = true;
		try {
			this.kept = await castTo({ engine: this.engine, ...this.what() });
			this.onhanded();
		} catch (e) {
			toasts.error('Could not start casting', e);
		}
	}
}
