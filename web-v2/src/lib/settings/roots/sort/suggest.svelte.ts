import { SvelteMap } from 'svelte/reactivity';
import { identifySearch, type IdentifyResult } from '#lib/api/identify.js';
import type { ManualCandidate } from '#lib/api/media-roots.js';
import { manualCandidate, resultKey, selection } from '#lib/identify/pick.js';
import type { Cluster } from './groups.js';
import { confidentResult } from './confident.js';
import { asManual } from './inbox.js';

type State = 'looking' | 'none' | ManualCandidate;

export function fromResult(r: IdentifyResult): ManualCandidate | null {
	const s = selection([r], { picks: [resultKey(r)], dropped: {}, detailsFrom: null });
	return s && manualCandidate(s);
}

const AT_ONCE = 2;

/** Looks up what a cluster's title is, a couple at a time, and remembers the answers. */
export class Suggestions {
	#found = new SvelteMap<string, State>();
	#queue: (() => Promise<void>)[] = [];
	#busy = 0;

	constructor(private kind: 'tv' | 'movie') {}

	/** A match the scan already made wins over a new search. */
	get(c: Cluster): ManualCandidate | null {
		const own = c.rows.find((r) => r.titleKey && r.kind !== 'none')?.item.candidate;
		if (own) return asManual(own);
		const s = this.#found.get(c.key);
		return s && s !== 'looking' && s !== 'none' ? s : null;
	}

	looking(c: Cluster): boolean {
		return this.#found.get(c.key) === 'looking';
	}

	want(c: Cluster) {
		if (this.#found.has(c.key) || this.get(c)) return;
		this.#found.set(c.key, 'looking');
		this.#queue.push(async () => {
			try {
				const { results } = await identifySearch({ q: c.title, domain: 'video', type: this.kind });
				const r = confidentResult(results, c.title, c.year);
				this.#found.set(c.key, (r && fromResult(r)) ?? 'none');
			} catch {
				this.#found.set(c.key, 'none');
			}
		});
		this.#next();
	}

	#next() {
		while (this.#busy < AT_ONCE && this.#queue.length) {
			this.#busy++;
			void this.#queue.shift()!().finally(() => {
				this.#busy--;
				this.#next();
			});
		}
	}
}
