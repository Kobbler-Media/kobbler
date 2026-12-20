import type { CalendarItem } from '#lib/api/types.js';

export const iso = (d: Date) =>
	`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface Day {
	date: string;
	day: number;
	inMonth: boolean;
	today: boolean;
}

/** Monday-first weeks covering a month, padded with the neighbouring days. */
export function monthGrid(year: number, month: number, today = iso(new Date())): Day[][] {
	const first = new Date(year, month, 1);
	const lead = (first.getDay() + 6) % 7;
	const start = new Date(year, month, 1 - lead);
	const weeks: Day[][] = [];
	for (let w = 0; w < 6; w++) {
		const week: Day[] = [];
		for (let i = 0; i < 7; i++) {
			const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + i);
			week.push({
				date: iso(d),
				day: d.getDate(),
				inMonth: d.getMonth() === month,
				today: iso(d) === today
			});
		}
		if (w > 3 && !week.some((d) => d.inMonth)) break;
		weeks.push(week);
	}
	return weeks;
}

/** The seven days of the Monday-first week containing a date. */
export function weekOf(date: string, today = iso(new Date())): Day[] {
	const [y, m, d] = date.split('-').map(Number);
	const at = new Date(y, m - 1, d);
	const lead = (at.getDay() + 6) % 7;
	return Array.from({ length: 7 }, (_, i) => {
		const x = new Date(y, m - 1, d - lead + i);
		return { date: iso(x), day: x.getDate(), inMonth: true, today: iso(x) === today };
	});
}

export function shiftDate(date: string, days: number): string {
	const [y, m, d] = date.split('-').map(Number);
	return iso(new Date(y, m - 1, d + days));
}

export function shiftMonth(date: string, months: number): string {
	const [y, m] = date.split('-').map(Number);
	return iso(new Date(y, m - 1 + months, 1));
}

export function byDate(items: CalendarItem[], kinds: Set<string>): Map<string, CalendarItem[]> {
	const map = new Map<string, CalendarItem[]>();
	for (const it of items) {
		if (kinds.size && !kinds.has(it.media_type)) continue;
		const day = it.date.slice(0, 10);
		const list = map.get(day);
		if (list) list.push(it);
		else map.set(day, [it]);
	}
	return map;
}

export type View = 'month' | 'week' | 'list';

/** The fetch window for a view: the whole padded month grid, the month itself, or one week.
 *  `to` is the day after the last one shown, because the API leaves that day out. */
export function viewRange(view: View, date: string): { from: string; to: string } {
	if (view === 'week') {
		const w = weekOf(date);
		return { from: w[0].date, to: shiftDate(w[6].date, 1) };
	}
	const [y, m] = date.split('-').map(Number);
	if (view === 'list') return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 1)) };
	const g = monthGrid(y, m - 1);
	return { from: g[0][0].date, to: shiftDate(g.at(-1)!.at(-1)!.date, 1) };
}

export function monthLabel(date: string): string {
	const [y, m] = date.split('-').map(Number);
	return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

export function weekLabel(days: Day[]): string {
	const f = (s: string) => {
		const [y, m, d] = s.split('-').map(Number);
		return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
	};
	return `${f(days[0].date)} to ${f(days[6].date)}`;
}

const local = (date: string) => {
	const [y, m, d] = date.slice(0, 10).split('-').map(Number);
	return new Date(y, m - 1, d);
};

export function dayName(date: string, style: 'long' | 'short' = 'long'): string {
	return local(date).toLocaleDateString('en-GB', { weekday: style, day: 'numeric', month: style });
}

/** "Today", "Tomorrow" or "Yesterday"; nothing for any other day. */
export function relativeDay(date: string, today = iso(new Date())): string | null {
	const days = Math.round((local(date).getTime() - local(today).getTime()) / 86_400_000);
	return { '-1': 'Yesterday', '0': 'Today', '1': 'Tomorrow' }[String(days)] ?? null;
}

/** When something comes out, as short as it can be said: "Today", "Mon", "8 Jan", "8 Jan 2027". */
export function comingLabel(date: string, today = iso(new Date())): string {
	const near = relativeDay(date, today);
	if (near) return near;
	const d = local(date);
	const week = date.slice(0, 10) > today && date.slice(0, 10) < shiftDate(today, 7);
	if (week) return d.toLocaleDateString('en-GB', { weekday: 'short' });
	return d.toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'short',
		year: d.getFullYear() === local(today).getFullYear() ? undefined : 'numeric'
	});
}

/** Home's "This week": only what is still to come, so nothing already here or already seen. */
export function stillToCome(items: CalendarItem[], today = iso(new Date())): CalendarItem[] {
	return items
		.filter((i) => !i.in_library && !i.watched && i.date.slice(0, 10) >= today)
		.sort((a, b) => a.date.localeCompare(b.date));
}
