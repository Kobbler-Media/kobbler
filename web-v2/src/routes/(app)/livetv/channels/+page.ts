import { redirect } from '@sveltejs/kit';
import { getLivetvChannels, getLivetvLeases, getLivetvTuners } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { lineupQuery, readFilters } from '#lib/livetv/lineup.js';
import { canUseTuners } from '#lib/livetv/sources.js';
import { auth } from '#lib/state/auth.svelte.js';
import { link } from '#lib/shell/link.js';

export async function load({ url }) {
	if (!canUseTuners(await auth.role())) redirect(307, link('/livetv'));
	const filters = readFilters(url.searchParams);
	const [tuners, leases, list, all] = await Promise.all([
		must(getLivetvTuners()),
		must(getLivetvLeases()),
		must(getLivetvChannels(lineupQuery(filters))),
		must(getLivetvChannels({ limit: 1 }))
	]);
	return {
		tuners: tuners.items,
		leases,
		channels: list.items,
		total: list.total,
		facets: all.facets,
		everything: all.total,
		filters
	};
}
