import type { PlaybackAudioTrack, PlaybackLoudness } from '#lib/api/types.js';

const TARGET_LUFS = -20;
const MAX_BOOST_DB = 6;
const PEAK_CEILING_DB = -1;

/**
 * Players fold surround down to stereo without normalizing and apply gain after it, so
 * a boost is capped by the measured peak of that fold-down. Cuts are never deepened:
 * levelling should not make clipping worse, nor invent attenuation of its own.
 */
export function levellingGain({ lufs, downmix_peak_db }: PlaybackLoudness): number {
	if (lufs == null || !isFinite(lufs)) return 1;
	const headroomDb =
		downmix_peak_db == null ? Infinity : Math.max(PEAK_CEILING_DB - downmix_peak_db, 0);
	const gainDb = Math.min(TARGET_LUFS - lufs, MAX_BOOST_DB, headroomDb);
	return Math.pow(10, gainDb / 20);
}

/** The levels of the track playing, or of the default track until one is chosen. */
export function activeTrackLoudness(
	tracks: PlaybackAudioTrack[],
	activeIndex: number | null
): PlaybackLoudness {
	const t = tracks.find((t) => t.stream_index === activeIndex) ?? tracks.find((t) => t.is_default);
	return t?.lufs == null ? {} : { lufs: t.lufs, downmix_peak_db: t.downmix_peak_db };
}
