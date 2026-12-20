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

export interface Section {
	id: string;
	label: string;
	count: number;
}

export interface PlacedSection extends Section {
	top: number;
	/** First line of this section in the list's overall numbering. */
	line: number;
	lines: number;
}

export interface Layout {
	sections: PlacedSection[];
	height: number;
	lines: number;
	cols: number;
	rowH: number;
	headH: number;
}

/** Stacks titled sections of equal-height rows, `cols` to a line. Empty sections vanish. */
export function layoutSections(
	sections: Section[],
	cols: number,
	rowH: number,
	headH: number
): Layout {
	let top = 0;
	let line = 0;
	const placed: PlacedSection[] = [];
	for (const s of sections) {
		if (!s.count) continue;
		const lines = Math.ceil(s.count / cols);
		placed.push({ ...s, top, line, lines });
		top += headH + lines * rowH;
		line += lines;
	}
	return { sections: placed, height: top, lines: line, cols, rowH, headH };
}

/** Lines on screen between two offsets into the list, with `over` spare on each side. */
export function visibleLines(l: Layout, start: number, end: number, over: number): Range {
	const at = (y: number, round: (n: number) => number) => {
		let line = 0;
		for (const s of l.sections) {
			if (y <= s.top) break;
			line = s.line + Math.min(s.lines, Math.max(0, round((y - s.top - l.headH) / l.rowH)));
		}
		return line;
	};
	const from = Math.max(0, at(start, Math.floor) - over);
	return { from, to: Math.max(from, Math.min(l.lines, at(end, Math.ceil) + over)) };
}

export interface Cell {
	section: string;
	index: number;
	col: number;
	top: number;
}

export function cellsIn(l: Layout, r: Range): Cell[] {
	const out: Cell[] = [];
	for (const s of l.sections) {
		const a = Math.max(r.from, s.line) - s.line;
		const b = Math.min(r.to, s.line + s.lines) - s.line;
		for (let i = a * l.cols; i < Math.min(b * l.cols, s.count); i++) {
			out.push({
				section: s.id,
				index: i,
				col: i % l.cols,
				top: s.top + l.headH + Math.floor(i / l.cols) * l.rowH
			});
		}
	}
	return out;
}
