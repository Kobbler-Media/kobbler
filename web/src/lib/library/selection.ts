/** Toggles one id, or with shift the whole run from the last clicked id to this one,
 *  set to the clicked card's new state, like a file manager. */
export function toggleSelection(
	selected: ReadonlySet<string>,
	order: string[],
	id: string,
	anchor: string | null,
	shift: boolean
): Set<string> {
	const next = new Set(selected);
	const on = !next.has(id);
	const a = anchor ? order.indexOf(anchor) : -1;
	const b = order.indexOf(id);
	if (shift && a >= 0 && b >= 0) {
		const [from, to] = a < b ? [a, b] : [b, a];
		for (const x of order.slice(from, to + 1)) {
			if (on) next.add(x);
			else next.delete(x);
		}
	} else if (on) next.add(id);
	else next.delete(id);
	return next;
}
