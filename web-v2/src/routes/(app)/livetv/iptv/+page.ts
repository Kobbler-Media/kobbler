import {
	getIptvChannels,
	getIptvEpgFavourites,
	getIptvEpgGrid,
	getIptvFavouriteGroups,
	getIptvFavourites,
	getIptvGroups,
	getIptvHistory,
	getIptvWatchMatches
} from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { fromIptv } from '#lib/livetv/guide.js';

const PAGE = 60;
const H = 3_600_000;

export async function load({ url }) {
	const group = url.searchParams.get('group') ?? '';
	const q = url.searchParams.get('q')?.trim() ?? '';
	const allLanguages = url.searchParams.get('lang') === 'all';
	const limit = Math.max(PAGE, Number(url.searchParams.get('n')) || PAGE);
	const now = Date.now();

	const [groups, favGroups, favourites, history, matches, list, favGrid] = await Promise.all([
		must(getIptvGroups()),
		must(getIptvFavouriteGroups()),
		must(getIptvFavourites()),
		must(getIptvHistory(12)),
		must(getIptvWatchMatches()),
		must(
			getIptvChannels({
				enabled: true,
				category: group || undefined,
				search: q || undefined,
				language: allLanguages ? 'all' : undefined,
				limit
			})
		),
		must(
			getIptvEpgFavourites({
				from: new Date(now - 24 * H).toISOString(),
				to: new Date(now + 3 * H).toISOString()
			})
		)
	]);

	const recentIds = history
		.map((h) => h.channel_id)
		.filter((id) => !favourites.some((f) => f.channel_id === id));
	const recent = recentIds.length
		? fromIptv(
				(
					await must(
						getIptvEpgGrid({
							from: new Date(now).toISOString(),
							to: new Date(now + 3 * H).toISOString(),
							channel_ids: recentIds.join(','),
							enabled_only: false
						})
					)
				).grid
			)
		: [];
	const shown = list.items.length
		? fromIptv(
				(
					await must(
						getIptvEpgGrid({
							from: new Date(now).toISOString(),
							to: new Date(now + 3 * H).toISOString(),
							channel_ids: list.items.map((c) => c.id).join(','),
							enabled_only: false
						})
					)
				).grid
			)
		: [];
	const recentOrder = new Map(recentIds.map((id, i) => [id, i]));
	recent.sort(
		(a, b) => (recentOrder.get(a.channel.id) ?? 0) - (recentOrder.get(b.channel.id) ?? 0)
	);

	return {
		groups: groups.filter((g) => g.enabled && g.channel_count > 0),
		favGroups,
		favourites: fromIptv(favGrid.grid),
		recent,
		matches,
		channels: shown,
		total: list.total,
		group,
		q,
		allLanguages,
		limit
	};
}
