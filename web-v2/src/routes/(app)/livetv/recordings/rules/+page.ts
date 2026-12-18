import {
	getIptvEpgGrid,
	getIptvSeriesRules,
	getLivetvChannels,
	getLivetvSeriesRules
} from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { forTunerProfiles } from '#lib/livetv/sources.js';

export async function load() {
	const [tunerRules, channels, iptvRules] = await Promise.all([
		must(forTunerProfiles(() => getLivetvSeriesRules().then((r) => r.items), null)),
		must(
			forTunerProfiles(
				() => getLivetvChannels({ enabled: true, limit: 500 }).then((r) => r.items),
				[]
			)
		),
		must(getIptvSeriesRules())
	]);
	const ids = [...new Set(iptvRules.map((r) => r.channel_id).filter((x): x is string => !!x))];
	const iptvNames: Record<string, string> = {};
	if (ids.length) {
		const now = new Date().toISOString();
		for (const g of (
			await must(
				getIptvEpgGrid({ from: now, to: now, channel_ids: ids.join(','), enabled_only: false })
			)
		).grid)
			iptvNames[g.channel.id] = g.channel.name;
	}
	return { tunerRules, channels, iptvRules, iptvNames };
}
