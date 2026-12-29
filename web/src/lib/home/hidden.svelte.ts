import { SvelteSet } from 'svelte/reactivity';
import { dismissForYou, dismissUpNext, undismissForYou } from '#lib/api/discover.js';
import { toasts } from '@koblibs/ui';
import { hiddenMessage, listName, type HideTarget } from './hide.js';

/** How long Undo stays on screen. Up next has no undo endpoint, so its dismissal is held back this long. */
export const UNDO_MS = 6000;

export interface HideDeps {
	dismissForYou: typeof dismissForYou;
	undismissForYou: typeof undismissForYou;
	dismissUpNext: typeof dismissUpNext;
	toasts: Pick<typeof toasts, 'show' | 'error'>;
}

const live: HideDeps = { dismissForYou, undismissForYou, dismissUpNext, toasts };

/** Tiles hidden from the home rails, with an Undo toast for each. */
export class HiddenTiles {
	keys = new SvelteSet<string>();
	#deps: HideDeps;

	constructor(deps: HideDeps = live) {
		this.#deps = deps;
	}

	has(key: string) {
		return this.keys.has(key);
	}

	/** `sent` reloads the lists once the server has dropped an Up next title. The title stops being
	 *  hidden after that, so adding it again later shows it. */
	async hide(
		key: string,
		target: HideTarget,
		title: string,
		sent: () => Promise<unknown>
	): Promise<void> {
		this.keys.add(key);
		if (target.kind === 'up-next') return this.#holdUpNext(key, target, title, sent);
		try {
			await this.#deps.dismissForYou(target.title);
		} catch (e) {
			this.keys.delete(key);
			this.#deps.toasts.error(`Could not hide ${title}`, e);
			return;
		}
		this.#deps.toasts.show(hiddenMessage(target, title), {
			ms: UNDO_MS,
			action: {
				label: 'Undo',
				run: () => {
					this.keys.delete(key);
					this.#deps.undismissForYou(target.title).catch((e) => {
						this.keys.add(key);
						this.#deps.toasts.error(`Could not bring back ${title}`, e);
					});
				}
			}
		});
	}

	#holdUpNext(
		key: string,
		target: Extract<HideTarget, { kind: 'up-next' }>,
		title: string,
		sent: () => Promise<unknown>
	) {
		const send = async () => {
			try {
				await this.#deps.dismissUpNext(target.media_type, target.media_id);
			} catch (e) {
				this.keys.delete(key);
				this.#deps.toasts.error(`Could not remove ${title} from ${listName(target)}`, e);
				return;
			}
			// Without fresh lists the old ones still hold the title, so it stays hidden.
			await sent().then(
				() => this.keys.delete(key),
				() => {}
			);
		};
		const timer = setTimeout(() => void send(), UNDO_MS);
		this.#deps.toasts.show(hiddenMessage(target, title), {
			ms: UNDO_MS,
			action: {
				label: 'Undo',
				run: () => {
					clearTimeout(timer);
					this.keys.delete(key);
				}
			}
		});
	}
}
