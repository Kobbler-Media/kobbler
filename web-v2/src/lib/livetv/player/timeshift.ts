import type { LivetvChannel } from '#lib/api/types.js';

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

/** Where the current programme started, in media seconds, or null if before the buffer. */
export function programmeStartAt(
	programmeStart: string | null | undefined,
	bufferStartMs: number,
	availableStart: number
): number | null {
	if (!programmeStart || !bufferStartMs) return null;
	const at = (Date.parse(programmeStart) - bufferStartMs) / 1000;
	return at >= availableStart - 2 ? Math.max(at, availableStart) : null;
}

export function channelLabel(c: Pick<LivetvChannel, 'lcn' | 'name'>): string {
	return c.lcn != null ? `${c.lcn} ${c.name}` : c.name;
}
