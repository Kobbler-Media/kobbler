/** Roving tabindex: one item in a list is tabbable, arrows move between them. */
export function nextIndex(
	key: string,
	current: number,
	count: number,
	orientation: 'vertical' | 'horizontal' = 'vertical'
): number | null {
	if (count === 0) return null;
	const [back, fwd] =
		orientation === 'vertical' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
	if (key === fwd) return (current + 1) % count;
	if (key === back) return (current - 1 + count) % count;
	if (key === 'Home') return 0;
	if (key === 'End') return count - 1;
	return null;
}

/** Svelte action over a container: items matching `selector` get tabindex
 *  0/-1 and arrow-key focus movement. The item marked aria-current (or the
 *  first) is the tab stop. */
export function roving(
	node: HTMLElement,
	opts: { selector: string; orientation?: 'vertical' | 'horizontal' }
) {
	let o = opts;
	const items = () => [...node.querySelectorAll<HTMLElement>(o.selector)];
	const sync = () => {
		const list = items();
		const active =
			list.find((el) => el === document.activeElement) ??
			list.find((el) => el.getAttribute('aria-current')) ??
			list[0];
		for (const el of list) el.tabIndex = el === active ? 0 : -1;
	};
	const onKey = (e: KeyboardEvent) => {
		const list = items();
		const i = list.indexOf(document.activeElement as HTMLElement);
		if (i < 0) return;
		const j = nextIndex(e.key, i, list.length, o.orientation);
		if (j === null) return;
		e.preventDefault();
		list[j].focus();
		sync();
	};
	const mo = new MutationObserver(sync);
	mo.observe(node, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ['aria-current']
	});
	node.addEventListener('keydown', onKey);
	node.addEventListener('focusin', sync);
	sync();
	return {
		update(next: typeof opts) {
			o = next;
			sync();
		},
		destroy() {
			mo.disconnect();
			node.removeEventListener('keydown', onKey);
			node.removeEventListener('focusin', sync);
		}
	};
}
