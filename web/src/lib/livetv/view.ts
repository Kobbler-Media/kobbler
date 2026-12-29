import { dayLabel, type Source, type Window } from './guide.js';

/** IPTV opens on what there is to watch; its time grid is one tab over. */
export type View = 'browse' | 'guide';

export interface DayOption {
	id: string;
	label: string;
}

const DAYS_BACK = 1;
const DAYS_AHEAD = 7;

export function readView(asked: string | null, source: Source, channel: string | null): View {
	return source === 'iptv' && asked !== 'guide' && !channel ? 'browse' : 'guide';
}

export function pickSource(
	asked: string | null,
	has: { tuner: boolean; iptv: boolean }
): Source | null {
	if (asked === 'iptv' && has.iptv) return 'iptv';
	if (has.tuner) return 'tuner';
	return has.iptv ? 'iptv' : null;
}

function midnight(t: number, plusDays: number): Date {
	const d = new Date(t);
	return new Date(d.getFullYear(), d.getMonth(), d.getDate() + plusDays);
}

/** "2026-12-20" in local time. */
export function dayId(t: number | Date): string {
	const d = new Date(t);
	const p = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Everything the grid can scroll through: yesterday (for catch-up) to a week ahead. */
export function guideSpan(now: number): Window {
	return {
		from: midnight(now, -DAYS_BACK).getTime(),
		to: midnight(now, DAYS_AHEAD + 1).getTime()
	};
}

export function dayOptions(now: number): DayOption[] {
	return Array.from({ length: DAYS_BACK + DAYS_AHEAD + 1 }, (_, i) => {
		const d = midnight(now, i - DAYS_BACK);
		return { id: dayId(d), label: dayLabel(d.getTime(), now) };
	});
}

/** Where a day opens: today at now, any other day at the start of the evening. */
export function dayAnchor(id: string | null, now: number): number {
	if (!id || id === dayId(now) || !dayOptions(now).some((d) => d.id === id)) return now;
	const [y, m, d] = id.split('-').map(Number);
	return new Date(y, m - 1, d, 18).getTime();
}

export interface Jump {
	label: string;
	t: number;
}

const SLOTS = [
	{ hour: 7, label: 'Morning' },
	{ hour: 19, label: 'Tonight' },
	{ hour: 23, label: 'Late' }
];

/** The next two times of day worth going to, soonest first. */
export function jumps(now: number): Jump[] {
	return [0, 1]
		.flatMap((plusDays) =>
			SLOTS.map(({ hour, label }) => ({ label, t: midnight(now, plusDays).setHours(hour) }))
		)
		.filter((j) => j.t - now > 3_600_000)
		.slice(0, 2);
}
