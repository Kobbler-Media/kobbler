// Two segments of slack: the playhead counts as live while it sits inside the
// holdback the player keeps on purpose.
export const LIVE_TOLERANCE_S = 6;

export function behindLabel(behindS: number): string {
	if (behindS < LIVE_TOLERANCE_S) return '';
	if (behindS < 90) return `${Math.round(behindS)} sec behind`;
	return `${Math.round(behindS / 60)} min behind`;
}

/** The channel `delta` steps along the lineup, wrapping like a remote does. */
export function neighbour<T extends { id: string }>(
	list: T[],
	currentId: string,
	delta: number
): T | null {
	if (list.length < 2) return null;
	const i = list.findIndex((c) => c.id === currentId);
	if (i < 0) return list[0];
	return list[(i + delta + list.length) % list.length];
}

/** A seek target kept inside what the buffer can play. */
export function clampSeek(t: number, availableStart: number, liveEdge: number): number {
	return Math.min(liveEdge, Math.max(availableStart, t));
}
