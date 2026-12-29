export interface Range {
	from: number;
	to: number;
}

/** The lines of height `size` that cover [start, end), with `over` spare on each side. */
export function lineRange(
	start: number,
	end: number,
	size: number,
	count: number,
	over: number
): Range {
	const from = Math.min(count, Math.max(0, Math.floor(start / size) - over));
	const to = Math.max(from, Math.min(count, Math.ceil(end / size) + over));
	return { from, to };
}

export function sameRange(a: Range, b: Range): boolean {
	return a.from === b.from && a.to === b.to;
}

/** One frame's worth of progress from `cur` to `want`: lines no longer wanted go at once, new
 *  ones arrive at most `step` at a time so a fast flick never mounts a screenful in one frame. */
export function growRange(cur: Range, want: Range, step: number): Range {
	let from = Math.max(cur.from, want.from);
	let to = Math.min(cur.to, want.to);
	if (from >= to) {
		from = want.from;
		return { from, to: Math.min(want.to, from + step) };
	}
	const down = Math.min(step, want.to - to);
	to += down;
	from -= Math.min(step - down, from - want.from);
	return { from, to };
}
