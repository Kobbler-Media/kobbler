export type Side = 'left' | 'middle' | 'right';
export type Way = 'across' | 'brightness' | 'volume' | 'nothing';

export interface Press {
	x: number;
	y: number;
	side: Side;
}

const EDGE = 24;
const DECIDE = 12;
const FULL_DRAG = 220;
export const CHANNEL_SWIPE = 50;

/** Null for a press on the edge, which belongs to the phone's own gestures. */
export function pressAt(x: number, y: number, width: number, height: number): Press | null {
	if (x < EDGE || y < EDGE || x > width - EDGE || y > height - EDGE) return null;
	return { x, y, side: x < width / 3 ? 'left' : x > (width * 2) / 3 ? 'right' : 'middle' };
}

/** The first few pixels decide what a drag does, and nothing changes it after that. */
export function wayOf(p: Press, x: number, y: number): Way | null {
	const dx = Math.abs(x - p.x);
	const dy = Math.abs(y - p.y);
	if (Math.hypot(dx, dy) < DECIDE) return null;
	if (dx > dy) return 'across';
	return p.side === 'left' ? 'brightness' : p.side === 'right' ? 'volume' : 'nothing';
}

export function dragged(from: number, p: Press, y: number, lowest = 0): number {
	return Math.min(1, Math.max(lowest, from + (p.y - y) / FULL_DRAG));
}

/** One second for each pixel. */
export function slidTo(position: number, p: Press, x: number, duration: number): number {
	return Math.min(duration, Math.max(0, position + (x - p.x)));
}
