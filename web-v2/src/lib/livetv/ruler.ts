import { dayLabel, ticks, type Window } from './guide.js';

const HOUR = 3_600_000;
const HOUR_PX = 110;
const SNAP = 400_000;

export const rulerX = (t: number, from: number) => ((t - from) / HOUR) * HOUR_PX;
export const rulerTime = (x: number, from: number) => Math.round(from + (x / HOUR_PX) * HOUR);

/** Null means "now", and stays now as the clock moves on. */
export const snapToNow = (t: number, now: number) => (Math.abs(t - now) < SNAP ? null : t);

export function rulerMarks(w: Window): { t: number; hour: boolean }[] {
	return ticks(w, 15).map((t) => ({ t, hour: new Date(t).getMinutes() === 0 }));
}

export function dayPart(t: number, now: number): string {
	const day = dayLabel(t, now);
	if (day !== 'Today' && day !== 'Tomorrow') return day;
	const h = new Date(t).getHours();
	if (h < 5) return 'Overnight';
	const part = h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'night';
	if (day === 'Tomorrow') return `Tomorrow ${part}`;
	return part === 'night' ? 'Tonight' : `This ${part}`;
}
