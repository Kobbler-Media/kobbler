import { getContext, setContext } from 'svelte';
import { howManyFit } from './overflow.js';

const KEY = Symbol('action overflow');
const MORE = ':scope > .more';
/** The round button, before there is one to measure. */
const MORE_WIDTH = 48;

export interface HiddenAction {
	label: string;
	icon: SVGElement | null;
	run: () => void;
}

/** Keeps a row of buttons on one line: what doesn't fit is hidden, and More lists it by name. */
export class ActionOverflow {
	hidden = $state.raw<HiddenAction[]>([]);
	/** The page has a More of its own. */
	hosted = $state(false);

	watch = (row: HTMLElement) => {
		const measure = () => this.#measure(row);
		const resized = new ResizeObserver(measure);
		const changed = new MutationObserver(measure);
		resized.observe(row);
		changed.observe(row, { childList: true, characterData: true, subtree: true });
		void document.fonts?.ready.then(measure);
		return () => {
			resized.disconnect();
			changed.disconnect();
		};
	};

	#measure(row: HTMLElement) {
		const more = row.querySelector<HTMLElement>(MORE);
		const [lead, ...buttons] = [...row.children].filter(
			(el): el is HTMLElement => el instanceof HTMLElement && el !== more
		);
		if (!lead) return;
		for (const b of buttons) b.hidden = false;
		const style = getComputedStyle(row);
		// A phone's row wraps under its lead and has room for all of them.
		const shown =
			style.flexWrap === 'wrap'
				? buttons.length
				: howManyFit(
						{
							lead: lead.offsetWidth,
							buttons: buttons.map((b) => b.offsetWidth),
							more: more?.offsetWidth ?? MORE_WIDTH,
							hasMore: this.hosted,
							gap: parseFloat(style.columnGap) || 0
						},
						row.clientWidth
					);
		const over = buttons.slice(shown);
		for (const b of over) b.hidden = true;
		const next = over.map((b) => ({
			label: b.textContent.trim(),
			icon: b.querySelector('svg'),
			run: () => b.click()
		}));
		if (next.map((a) => a.label).join() !== this.hidden.map((a) => a.label).join())
			this.hidden = next;
	}
}

export const provideOverflow = () => setContext(KEY, new ActionOverflow());
export const rowOverflow = () => getContext<ActionOverflow | undefined>(KEY);
