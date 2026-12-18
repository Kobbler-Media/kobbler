import {
	getIptvChannel,
	getIptvChannelSources,
	getIptvEpgGrid,
	getIptvFavourites
} from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { fromIptv } from '#lib/livetv/guide.js';

const H = 3_600_000;

export async function load({ params }) {
	const now = Date.now();
	const [channel, sources, favourites, grid] = await Promise.all([
		must(getIptvChannel(params.id)),
		must(getIptvChannelSources(params.id)),
		must(getIptvFavourites()),
		must(
			getIptvEpgGrid({
				from: new Date(now - 24 * H).toISOString(),
				to: new Date(now + 36 * H).toISOString(),
				channel_ids: params.id,
				enabled_only: false
			})
		)
	]);
	const row = fromIptv(grid.grid)[0] ?? {
		channel: {
			id: channel.id,
			name: channel.name,
			number: null,
			logo: channel.icon_url,
			source: 'iptv' as const,
			catchupDays: null
		},
		programmes: []
	};
	return { channel, sources, favourite: favourites.some((f) => f.channel_id === channel.id), row };
}
