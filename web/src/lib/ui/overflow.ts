/** How many of a row's buttons, first to last, fit beside its lead. The ones that don't are listed
 *  under More, which then needs a place too. */
export function howManyFit(
	row: { lead: number; buttons: number[]; more: number; hasMore: boolean; gap: number },
	room: number,
	most = Infinity
): number {
	const { lead, buttons, more, hasMore, gap } = row;
	const width = (shown: number) =>
		buttons.slice(0, shown).reduce((sum, w) => sum + gap + w, lead) +
		(hasMore || shown < buttons.length ? gap + more : 0);
	let shown = Math.min(most, buttons.length);
	while (shown > 0 && width(shown) > room) shown--;
	return shown;
}
