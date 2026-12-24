import { afterNavigate, goto } from '$app/navigation';
import type { Back } from './ui/Top.svelte';

/** The way out of the player: back to the page it was opened from, or to `href` when it was opened
 *  by its address. Call while a component initialises. */
export function wayOut(href: () => string, label: () => string): { leave: () => void; back: Back } {
	let cameFromApp = false;
	afterNavigate(({ from }) => {
		if (from) cameFromApp = true;
	});
	const leave = () => {
		if (cameFromApp) history.back();
		else void goto(href(), { replace: true });
	};
	return {
		leave,
		back: {
			get href() {
				return href();
			},
			get label() {
				return label();
			},
			onclick(e) {
				if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
				e.preventDefault();
				leave();
			}
		}
	};
}
