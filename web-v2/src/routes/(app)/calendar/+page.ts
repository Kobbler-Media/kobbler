import { getCalendar } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { gate } from '#lib/manage/gate.js';
import { iso, viewRange, type View } from '#lib/manage/calendar.js';

const VIEWS: string[] = ['month', 'week', 'list'] satisfies View[];

export async function load({ url }) {
	await gate('anyone');
	const asked = url.searchParams.get('view');
	const view = (
		asked && VIEWS.includes(asked)
			? asked
			: matchMedia('(max-width: 699px)').matches
				? 'list'
				: 'month'
	) as View;
	const raw = url.searchParams.get('date');
	const date = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : iso(new Date());
	const { from, to } = viewRange(view, date);
	return { view, date, items: await must(getCalendar(from, to)) } as const;
}
