/** Where a windowed grid's cells sit. The list is a run of items that can grow at both ends, so the
 *  column an item lands in comes from `base`, a number that goes down as earlier items arrive:
 *  nothing already on screen changes column. */

export interface Grid {
	cols: number;
	/** Cell height plus the gap under it. */
	rowH: number;
}

export interface Place {
	id: string;
	/** Pixels from the top of the view to the top of the item's row. */
	y: number;
}

/** Empty cells before the first item. */
export function lead(base: number, cols: number): number {
	return ((base % cols) + cols) % cols;
}

export function rowOf(index: number, base: number, cols: number): number {
	return Math.floor((index + lead(base, cols)) / cols);
}

export function rowCount(items: number, base: number, cols: number): number {
	return items === 0 ? 0 : rowOf(items - 1, base, cols) + 1;
}

/** The rows to draw, last one excluded: those on screen plus `overscan` each side.
 *  `top` is how far the view has scrolled past the top of the grid (negative above it). */
export function visibleRows(
	top: number,
	viewport: number,
	rows: number,
	rowH: number,
	overscan: number
): [first: number, end: number] {
	if (!rows || rowH <= 0) return [0, 0];
	const first = Math.floor(top / rowH) - overscan;
	const end = Math.ceil((top + viewport) / rowH) + overscan;
	const clamp = (n: number) => Math.min(rows, Math.max(0, n));
	return [Math.min(clamp(first), Math.max(0, rows - 1)), clamp(end)];
}

/** The items in rows [first, end). */
export function itemsInRows(
	first: number,
	end: number,
	items: number,
	base: number,
	cols: number
): [from: number, to: number] {
	const skip = lead(base, cols);
	const clamp = (n: number) => Math.min(items, Math.max(0, n));
	return [clamp(first * cols - skip), clamp(end * cols - skip)];
}

/** The first item at or below the top of the view, and where it sits. */
export function placeAt(
	top: number,
	ids: readonly string[],
	base: number,
	{ cols, rowH }: Grid
): Place | null {
	const rows = rowCount(ids.length, base, cols);
	if (!rows) return null;
	const row = Math.min(rows - 1, Math.max(0, Math.ceil((top - rowH / 2) / rowH)));
	const [from] = itemsInRows(row, row + 1, ids.length, base, cols);
	return { id: ids[from], y: row * rowH - top };
}

/** How far down the grid the view must be for `place` to look as it did; null if the item is gone. */
export function topFor(
	place: Place,
	ids: readonly string[],
	base: number,
	{ cols, rowH }: Grid
): number | null {
	const i = ids.indexOf(place.id);
	return i < 0 ? null : rowOf(i, base, cols) * rowH - place.y;
}
