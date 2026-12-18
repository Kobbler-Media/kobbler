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

/** The fetch window for a view: the whole padded month grid, or one week. */
export function viewRange(view: 'month' | 'week', date: string): { from: string; to: string } {
	if (view === 'week') {
		const w = weekOf(date);
		return { from: w[0].date, to: w[6].date };
	}
	const [y, m] = date.split('-').map(Number);
	const g = monthGrid(y, m - 1);
	return { from: g[0][0].date, to: g.at(-1)!.at(-1)!.date };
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
