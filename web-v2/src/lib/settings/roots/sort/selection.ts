/** Tap toggles one; shift-tap (or a pending "select a run") adds every row between the last tap and this one. */
export function tap(
	sel: string[],
	id: string,
	order: string[],
	anchor: string | null,
	run: boolean
): { sel: string[]; anchor: string } {
	if (run && anchor) {
		const a = order.indexOf(anchor);
		const b = order.indexOf(id);
		if (a >= 0 && b >= 0) {
			const span = order.slice(Math.min(a, b), Math.max(a, b) + 1);
			return { sel: [...new Set([...sel, ...span])], anchor: id };
		}
	}
	return { sel: sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id], anchor: id };
}

/** Selected ids in the order they appear on screen, which is the order episodes get numbered in. */
export function inOrder(sel: string[], order: string[]): string[] {
	return order.filter((id) => sel.includes(id));
}
