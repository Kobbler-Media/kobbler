import { itemAt, itemsOf } from '../bundle.js';
import type { GuideProgramme } from '../guide.js';

const MIN = 60_000;

/** The live bar in clock times: a programme or a run of short ones, or with no listings from
 *  tuning in until now. */
export interface LiveBar {
	start: number;
	end: number;
	/** Where rewinding stops, or null when this channel cannot rewind. */
	from: number | null;
	/** Where a run changes show. */
	ticks: number[];
	listed: boolean;
}

export function liveBar(o: {
	programmes: GuideProgramme[];
	/** The moment on screen. */
	at: number;
	now: number;
	/** The earliest moment that can still be played, or null. */
	from: number | null;
}): LiveBar {
	const item = itemAt(itemsOf(o.programmes), o.at);
	if (!item) {
		const start = Math.min(o.from ?? o.now, o.now - MIN);
		return { start, end: o.now, from: o.from, ticks: [], listed: false };
	}
	return {
		start: item.start,
		end: item.end,
		from: o.from === null ? null : Math.min(item.end, Math.max(item.start, o.from)),
		ticks: item.shows.map((s) => s.start).filter((t) => t > item.start && t < item.end),
		listed: true
	};
}

/** Percent along the bar. */
export function along(bar: Pick<LiveBar, 'start' | 'end'>, t: number): number {
	if (bar.end <= bar.start) return 0;
	return Math.min(100, Math.max(0, ((t - bar.start) / (bar.end - bar.start)) * 100));
}

/** The moment a press on the bar asks for, kept inside what can be played. */
export function askedFor(bar: LiveBar, fraction: number, now: number): number | null {
	if (bar.from === null) return null;
	const t = bar.start + fraction * (bar.end - bar.start);
	return Math.min(now, bar.end, Math.max(bar.from, t));
}

/** The show on at a moment, and what follows it. Inside a run that is one of the short shows. */
export function showsAt(
	programmes: GuideProgramme[],
	t: number
): { show?: GuideProgramme; next?: GuideProgramme } {
	const shows = itemsOf(programmes).flatMap((i) => i.shows);
	const item = itemAt(itemsOf(programmes), t);
	const show = item?.shows.findLast((s) => s.start <= t);
	return { show, next: shows.find((s) => s.start > t) };
}
