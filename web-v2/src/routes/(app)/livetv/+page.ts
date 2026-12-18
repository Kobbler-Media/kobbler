import {
	getIptvChannels,
	getIptvEpgGrid,
	getIptvGroups,
	getLivetvChannels,
	getLivetvGuide,
	searchIptvEpg
} from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { forTunerProfiles } from '#lib/livetv/sources.js';
import {
	fromIptv,
	fromTuner,
	guideWindow,
	hitsFromIptvSearch,
	hitsFromRows,
	type GuideRow,
	type Hit,
	type Source
} from '#lib/livetv/guide.js';

const HOURS = 6;
const PAGE = 50;

export async function load({ url }) {
	const at = Number(url.searchParams.get('at')) || Date.now();
	const win = guideWindow(at, HOURS);
	const from = new Date(win.from).toISOString();
	const to = new Date(win.to).toISOString();
	const q = url.searchParams.get('q')?.trim() ?? '';
	const filter = url.searchParams.get('filter') ?? '';
	const limit = Math.max(PAGE, Number(url.searchParams.get('n')) || PAGE);

	const [tunerChannels, iptvTotal] = await Promise.all([
		must(
			forTunerProfiles(() => getLivetvChannels({ enabled: true, limit: 500 }), {
				items: [],
				total: 0,
				facets: null as never
			})
		),
		must(getIptvChannels({ enabled: true, limit: 1 }).then((r) => r.total))
	]);
	const hasTuner = tunerChannels.total > 0;
	const asked = url.searchParams.get('source') as Source | null;
	const source: Source | null =
		asked === 'iptv' && iptvTotal
			? 'iptv'
			: asked === 'tuner' && hasTuner
				? 'tuner'
				: hasTuner
					? 'tuner'
					: iptvTotal
						? 'iptv'
						: null;

	let rows: GuideRow[] = [];
	let hits: Hit[] = [];
	let more = false;
	let filters: { value: string; label: string }[] = [];

	if (source === 'tuner') {
		filters = (tunerChannels.facets?.network ?? []).map((f) => ({
			value: f.value,
			label: f.label
		}));
		const ids = filter
			? tunerChannels.items
					.filter((c) => (c.network ?? '') === filter)
					.map((c) => c.id)
					.join(',')
			: undefined;
		const guide = await must(
			getLivetvGuide({ from, to, channel_ids: ids, search: q || undefined })
		);
		if (q) hits = hitsFromRows(fromTuner(guide.channels));
		else rows = fromTuner(guide.channels);
	} else if (source === 'iptv') {
		const [groups, list] = await Promise.all([
			must(getIptvGroups()),
			must(getIptvChannels({ enabled: true, category: filter || undefined, limit }))
		]);
		filters = groups
			.filter((g) => g.enabled && g.channel_count > 0)
			.map((g) => ({ value: g.slug, label: g.name }));
		more = list.total > list.items.length;
		if (q) {
			hits = hitsFromIptvSearch(await must(searchIptvEpg(q, { from, limit: 50 })));
		} else if (list.items.length) {
			const grid = await must(
				getIptvEpgGrid({ from, to, channel_ids: list.items.map((c) => c.id).join(',') })
			);
			rows = fromIptv(grid.grid);
		}
	}

	return {
		source,
		hasTuner,
		hasIptv: iptvTotal > 0,
		win,
		rows,
		hits,
		q,
		filter,
		filters,
		more,
		limit
	};
}
