import type { WatchProgress } from '#lib/api/types.js';

// A save this close to where this player already is, is the same place.
const MIN_DELTA_SECONDS = 30;
export const STAY_SECONDS = 15;

export interface HandoffContext {
	scopeId: string | null;
	clientId: string;
	/** Server-clock ms of the newest save already accounted for. */
	since: number;
	playing: boolean;
	mediaId: string | null;
	position: number;
}

/**
 * Another of this viewer's devices saved a position. Offer to follow it only
 * when it is newer, from elsewhere, about this title, and this player is
 * paused: playing here means watching here.
 */
export function judgeHandoff(p: WatchProgress, c: HandoffContext): 'offer' | 'absorb' | 'ignore' {
	if (!c.scopeId || p.scope_id !== c.scopeId || p.client_id === c.clientId) return 'ignore';
	const savedAt = Date.parse(p.saved_at);
	if (!(savedAt > c.since) || c.playing) return 'ignore';
	if (p.media_id === c.mediaId && Math.abs(p.position_seconds - c.position) < MIN_DELTA_SECONDS)
		return 'absorb';
	return 'offer';
}
