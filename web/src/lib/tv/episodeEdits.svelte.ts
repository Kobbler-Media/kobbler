import { SvelteMap } from 'svelte/reactivity';
import type { TvEpisode } from '#lib/api/types.js';

export type EpisodePatch = Partial<
	Pick<TvEpisode, 'watched' | 'watch_position_seconds' | 'want_status'>
>;

interface Edit {
	patch: EpisodePatch;
	saved: boolean;
}

/** Changes shown before the server has them. A failed write takes its own change back;
 *  a saved one stays until the reloaded list carries it. */
export class EpisodeEdits {
	#edits = new SvelteMap<string, Edit[]>();
	// One write at a time, so tapping on and off again reaches the server in that order.
	#tail: Promise<unknown> = Promise.resolve();

	apply(e: TvEpisode): TvEpisode {
		const edits = this.#edits.get(e.id);
		return edits ? Object.assign({}, e, ...edits.map((x) => x.patch)) : e;
	}

	async write(id: string, patch: EpisodePatch, save: () => Promise<unknown>): Promise<void> {
		const edit: Edit = { patch, saved: false };
		this.#edits.set(id, [...(this.#edits.get(id) ?? []), edit]);
		const run = this.#tail.then(save);
		this.#tail = run.catch(() => {});
		try {
			await run;
			edit.saved = true;
		} catch (e) {
			this.#keep(id, (x) => x !== edit);
			throw e;
		}
	}

	/** The list was fetched again: what was saved is in it now. */
	reloaded() {
		for (const id of [...this.#edits.keys()]) this.#keep(id, (x) => !x.saved);
	}

	#keep(id: string, want: (e: Edit) => boolean) {
		const left = (this.#edits.get(id) ?? []).filter(want);
		if (left.length) this.#edits.set(id, left);
		else this.#edits.delete(id);
	}
}
