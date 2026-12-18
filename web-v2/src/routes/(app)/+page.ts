import { getCalendar, getDiscoverLists } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load() {
	const today = new Date();
	const week = new Date(today.getTime() + 7 * 86_400_000);
	const iso = (d: Date) => d.toISOString().slice(0, 10);
	const [discover, calendar] = await Promise.all([
		must(getDiscoverLists()),
		getCalendar(iso(today), iso(week)).catch(() => [])
	]);
	return { discover, calendar };
}
