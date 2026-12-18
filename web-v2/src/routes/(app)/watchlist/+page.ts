import { listWatchlist } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load({ depends }) {
	depends('kob:watchlist');
	return { entries: await must(listWatchlist()) };
}
