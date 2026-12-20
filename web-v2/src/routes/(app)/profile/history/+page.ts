import { getStremioHistory, getWatchHistory } from '#lib/api/discover.js';
import { must } from '#lib/api/load.js';
import { gate } from '#lib/manage/gate.js';
import { PAGE } from '#lib/history/history.js';

export async function load() {
	await gate('member');
	const [watched, stremio] = await Promise.all([
		must(getWatchHistory({ limit: PAGE })),
		must(getStremioHistory())
	]);
	return { watched, stremio, barTitle: 'Watch history' };
}
