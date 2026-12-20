import { toggleSelection } from '../selection.js';

/** The ticked titles of one list. */
export class Selection {
	ids = $state.raw<ReadonlySet<string>>(new Set());
	#anchor: string | null = null;

	get active() {
		return this.ids.size > 0;
	}

	/** `order` is the list as shown, so shift-click can take the run in between. */
	toggle(order: string[], id: string, shift: boolean) {
		this.ids = toggleSelection(this.ids, order, id, this.#anchor, shift);
		this.#anchor = id;
	}

	all(ids: string[]) {
		this.ids = new Set(ids);
	}

	clear() {
		this.ids = new Set();
		this.#anchor = null;
	}
}
