import type { DiscoverTitle } from '#lib/library/discoverDetail.js';
import { placeOf } from '../pip/place.js';
import { requestAt } from '../request.js';
import { chosenStream } from './chosen.js';
import type { Outlook, StreamSource } from './source.svelte.js';

/** Where Stream goes, and the title when it is not in the library yet. */
export interface StreamAsk {
	href: string;
	title?: DiscoverTitle | null;
}

/** Looks for streams while a title's page is open. Call during component init. What it finds is what
 *  Stream plays and what the list of streams shows, so nothing is searched for twice. */
export class StreamOutlook {
	state = $state<'finding' | Outlook>('finding');
	source = $state.raw<StreamSource | null>(null);
	#ask: () => StreamAsk | null;

	constructor(ask: () => StreamAsk | null) {
		this.#ask = ask;
		const req = $derived.by(() => {
			const href = ask()?.href;
			return href ? requestAt(href) : null;
		});
		const place = $derived(req && placeOf(req));
		$effect(() => {
			if (!place || !req) return;
			let on = true;
			this.state = 'finding';
			this.source = null;
			const wanted = req;
			const title = ask()?.title ?? null;
			void Promise.all([import('./create.js'), import('./target.js')])
				.then(([{ streamSource }, { targetFor }]) => {
					if (!on) return;
					this.source = streamSource(targetFor(wanted, title));
					return this.source.prepare();
				})
				.catch(() => 'failed' as const)
				.then((outlook) => on && outlook && (this.state = outlook));
			return () => (on = false);
		});
	}

	/** Hands what was found to the player that opens next. A search that failed is left for it to repeat. */
	take() {
		const href = this.#ask()?.href;
		const req = href && requestAt(href);
		if (req && this.source && this.state === 'ready') chosenStream.set(req, this.source);
	}
}
