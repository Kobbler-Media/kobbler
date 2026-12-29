import { getUpcoming, listWatchlist } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { home } from '#lib/home/feed.svelte.js';

export async function load({ depends }) {
	depends('kob:watchlist');
	const upcoming = getUpcoming().catch(() => null);
	const [entries] = await Promise.all([must(listWatchlist()), must(home.open())]);
	return { entries, upcoming };
}
