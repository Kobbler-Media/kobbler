import { getCalendar } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { gate } from '#lib/manage/gate.js';
import { iso, viewRange } from '#lib/manage/calendar.js';

export async function load({ url }) {
	await gate('anyone');
	const view = url.searchParams.get('view') === 'week' ? 'week' : 'month';
	const raw = url.searchParams.get('date');
	const date = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : iso(new Date());
	const { from, to } = viewRange(view, date);
	return { view, date, items: await must(getCalendar(from, to)) } as const;
}
