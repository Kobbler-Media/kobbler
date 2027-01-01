import { getContext, setContext } from 'svelte';
import { howManyFit } from './overflow.js';

const KEY = Symbol('action overflow');
const MORE = ':scope > .more';
/** The round button, before there is one to measure. */
const MORE_WIDTH = 48;
/** Beside the lead, or under it on a phone; past these a row stops being something to read at a
 *  glance. */
const MOST = 2;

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
	#over: HTMLElement[] = [];
	#drawn: string[] = [];

	watch = (row: HTMLElement) => {
		const measure = () => this.#measure(row);
		const resized = new ResizeObserver(measure);
		const changed = new MutationObserver(measure);
		resized.observe(row.parentElement ?? row);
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
			(el): el is HTMLElement =>
				el instanceof HTMLElement && el !== more && el.role !== 'presentation'
		);
		if (!lead) return;
		row.style.setProperty('--lead', `${lead.offsetWidth}px`);
		for (const b of buttons) b.hidden = false;
		const style = getComputedStyle(row);
		// The row is only as wide as what it shows, so what holds it says how much room there is.
		const room = (row.parentElement ?? row).clientWidth;
		const shown =
			style.flexWrap === 'wrap'
				? Math.min(MOST, buttons.length)
				: howManyFit(
						{
							lead: lead.offsetWidth,
							buttons: buttons.map((b) => b.offsetWidth),
							more: more?.offsetWidth ?? MORE_WIDTH,
							hasMore: this.hosted,
							gap: parseFloat(style.columnGap) || 0
						},
						room,
						MOST
					);
		const over = buttons.slice(shown);
		for (const b of over) b.hidden = true;
		const now = over.map((b) => b.innerHTML);
		// Drawing the list changes the row, which measures again: only a real change may redraw it.
		if (
			over.every((b, i) => b === this.#over[i] && now[i] === this.#drawn[i]) &&
			over.length === this.#over.length
		)
			return;
		this.#over = over;
		this.#drawn = now;
		this.hidden = over.map((b) => ({
			label: b.textContent.trim(),
			icon: b.querySelector('svg'),
			run: () => b.click()
		}));
	}
}

export const provideOverflow = () => setContext(KEY, new ActionOverflow());
export const rowOverflow = () => getContext<ActionOverflow | undefined>(KEY);
