/** Click toggles one id; shift-click selects the range from the last click. */
export function toggleSelection(
	selected: ReadonlySet<string>,
	order: string[],
	id: string,
	anchor: string | null,
	shift: boolean
): { selected: Set<string>; anchor: string } {
	const next = new Set(selected);
	const a = anchor ? order.indexOf(anchor) : -1;
	const b = order.indexOf(id);
	if (shift && a >= 0 && b >= 0) {
		const on = selected.has(anchor!);
		for (const x of order.slice(Math.min(a, b), Math.max(a, b) + 1)) {
			if (on) next.add(x);
			else next.delete(x);
		}
	} else if (next.has(id)) next.delete(id);
	else next.add(id);
	return { selected: next, anchor: id };
}
