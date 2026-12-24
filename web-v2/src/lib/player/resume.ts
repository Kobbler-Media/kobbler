import type { SkipSegment } from '#lib/api/types.js';

const RESUME_MIN_S = 5;
/** With no credits to go by, a position this near the end is the end. */
const END_MARGIN_S = 15;

/** The server counts a title watched at 90%, which can be before the ending. Someone who stopped
 *  there opens at the top, so this is the place to offer them, or null. */
export function stoppedEarly(
	saved: { position: number | null; watched: boolean | null } | null,
	segments: SkipSegment[],
	duration: number
): number | null {
	const at = saved?.position ?? 0;
	if (!saved?.watched || at <= RESUME_MIN_S || duration <= 0) return null;
	const credits = segments.filter((s) => s.segment_type === 'credits').map((s) => s.start_seconds);
	const ending = credits.length ? Math.min(...credits) : duration - END_MARGIN_S;
	return at < ending ? at : null;
}
