import { dayLabel, type Source, type Window } from './guide.js';

export type View = 'now' | 'guide' | 'foryou';

export interface DayOption {
	id: string;
	label: string;
}

const DAYS_BACK = 1;
const DAYS_AHEAD = 7;

/** An address without a view gets the list on a phone and the grid on a wide screen. */
export function readView(asked: string | null, phone: boolean, channel: string | null): View {
	if (asked === 'now' || asked === 'guide' || asked === 'foryou') return asked;
	return phone && !channel ? 'now' : 'guide';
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
