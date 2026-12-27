export type TapZone = 'back' | 'center' | 'forward';

export interface Tap {
	zone: TapZone;
	at: number;
}

export const DOUBLE_TAP_MS = 300;

/** Thirds of the picture: left seeks back, right forward, the middle plays and pauses. */
export function tapZone(x: number, width: number): TapZone {
	if (width <= 0) return 'center';
	if (x < width / 3) return 'back';
	if (x > (width * 2) / 3) return 'forward';
	return 'center';
}

/** A second tap on the same side soon after the last one seeks, and so does each tap after it. */
export function isSeekTap(prev: Tap | null, next: Tap): boolean {
	return next.zone !== 'center' && prev?.zone === next.zone && next.at - prev.at <= DOUBLE_TAP_MS;
}

export type TapAction = 'toggle' | 'show' | 'hide' | 'seek' | 'nothing';

/** The middle plays and pauses, and so does anywhere while paused; the sides reach the controls
 *  without pausing. */
export function tapAction(
	prev: Tap | null,
	next: Tap,
	on: { playing: boolean; controls: boolean; canSeek: boolean }
): TapAction {
	if (on.canSeek && isSeekTap(prev, next)) return 'seek';
	const middle = next.zone === 'center';
	if (middle && prev?.zone === 'center' && next.at - prev.at <= DOUBLE_TAP_MS) return 'nothing';
	if (middle || !on.playing) return 'toggle';
	return on.controls ? 'hide' : 'show';
}
