import type { PlaybackLoudness } from '#lib/api/types.js';

const TARGET_LUFS = -20;
const MAX_BOOST_DB = 6;
const PEAK_CEILING_DB = -1;

/** A boost is capped by the measured peak so levelling never adds clipping;
 *  quiet files are lifted at most 6 dB. */
export function levellingGain({ lufs, downmix_peak_db }: PlaybackLoudness): number {
	if (lufs == null || !isFinite(lufs)) return 1;
	const headroomDb =
		downmix_peak_db == null ? Infinity : Math.max(PEAK_CEILING_DB - downmix_peak_db, 0);
	const gainDb = Math.min(TARGET_LUFS - lufs, MAX_BOOST_DB, headroomDb);
	return Math.pow(10, gainDb / 20);
}

/** Seconds to rewind when resuming: a short pause resumes in place, a long one
 *  steps back so the listener catches the thread again. */
export function resumeRewind(pausedMs: number): number {
	if (pausedMs > 5 * 60_000) return 10;
	if (pausedMs > 60_000) return 5;
	return 0;
}
