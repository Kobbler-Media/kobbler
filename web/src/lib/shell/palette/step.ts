export interface Box {
	x: number;
	y: number;
}

export type Direction = 'up' | 'down' | 'left' | 'right';

/** Where an arrow key goes from `at`, over posters side by side and rows alike. */
export function step(boxes: Box[], at: number, to: Direction): number {
	const from = boxes[at];
	if (!from) return boxes.length ? 0 : -1;
	if (to === 'left' || to === 'right') {
		const next = at + (to === 'left' ? -1 : 1);
		return boxes[next]?.y === from.y ? next : at;
	}
	const ahead = boxes.filter((b) => (to === 'down' ? b.y > from.y : b.y < from.y));
	if (!ahead.length) return at;
	const line = (to === 'down' ? Math.min : Math.max)(...ahead.map((b) => b.y));
	return boxes.reduce(
		(best, b, i) =>
			b.y === line && (best < 0 || Math.abs(b.x - from.x) < Math.abs(boxes[best].x - from.x))
				? i
				: best,
		-1
	);
}
