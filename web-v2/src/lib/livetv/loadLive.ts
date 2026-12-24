import {
	getIptvChannels,
	getIptvEpgFavourites,
	getIptvEpgGrid,
	getIptvFavouriteGroups,
	getIptvGroups,
	getIptvHistory,
	getLivetvGuide,
	searchIptvEpg
} from '#lib/api/index.js';
import type { IptvChannelInfo } from '#lib/api/iptv.js';
import { must } from '#lib/api/load.js';
import { FAVOURITES, iptvGroups, networkGroups, type ChannelGroup } from './groups.js';
import {
	fromIptv,
	fromTuner,
	hitsFromIptvSearch,
	hitsFromRows,
	bareChannel,
	type GuideChannel,
	type GuideRow,
	type Hit,
	type Source
} from './guide.js';
import { BLOCK, blockOf, GuideStore, type GuideFeed } from './guideStore.svelte.js';

export interface LiveQuery {
	group: string;
	q: string;
	allLanguages: boolean;
}

export interface LiveData {
	source: Source;
	store: GuideStore;
	favouriteIds: string[];
	/** IPTV favourites, then what was watched lately. Null where there are none, or they are not shown. */
	yours: GuideStore | null;
	groups: Promise<ChannelGroup[]>;
	/** Programmes matching the search, when there is one. */
	hits: Promise<Hit[]> | null;
}

const PAGE = 60;
const RECENT = 6;
const iso = (t: number) => new Date(t).toISOString();
/** This block and the next, so now and next are there without a second request. */
const opening = (now: number) => ({ from: blockOf(now) * BLOCK, to: (blockOf(now) + 2) * BLOCK });

export async function loadTuner({ group, q }: LiveQuery): Promise<LiveData> {
	const now = Date.now();
	const w = opening(now);
	const guide = await must(getLivetvGuide({ from: iso(w.from), to: iso(w.to), stacked: true }));
	const favouriteIds = new Set(
		guide.channels.filter((r) => r.channel.favourite).map((r) => r.channel.id)
	);
	const all = fromTuner(guide.channels);
	const needle = q.toLowerCase();
	const rows = all.filter(
		({ channel: c }) =>
			(!group || c.group === group || (group === FAVOURITES && favouriteIds.has(c.id))) &&
			(!q || c.name.toLowerCase().includes(needle) || String(c.number ?? '') === q)
	);
	const channels = rows.map((r) => r.channel);
	const feed: GuideFeed = {
		channels: async (offset, limit) => ({
			items: channels.slice(offset, offset + limit),
			total: channels.length
		}),
		programmes: async (ids, from, to) =>
			fromTuner(
				(
					await getLivetvGuide({
						from: iso(from),
						to: iso(to),
						channel_ids: ids.join(','),
						stacked: true
					})
				).channels
			)
	};
	return {
		source: 'tuner',
		store: new GuideStore(feed, { channels, total: channels.length, rows, window: w }),
		favouriteIds: [...favouriteIds],
		yours: null,
		groups: Promise.resolve(
			networkGroups(
				all.map((r) => r.channel),
				favouriteIds.size
			)
		),
		hits: q
			? must(
					getLivetvGuide({
						from: iso(now),
						to: iso(now + 7 * 24 * 3_600_000),
						search: q,
						stacked: true
					})
				).then((r) => hitsFromRows(fromTuner(r.channels)))
			: null
	};
}

const fromInfo = (c: IptvChannelInfo): GuideChannel => ({
	...bareChannel('iptv', c.id, c.name, c.icon_url),
	group: c.category
});

async function iptvRows(ids: string[], from: number, to: number): Promise<GuideRow[]> {
	if (!ids.length) return [];
	const r = await getIptvEpgGrid({
		from: iso(from),
		to: iso(to),
		channel_ids: ids.join(','),
		enabled_only: false
	});
	const byId = new Map(fromIptv(r.grid).map((row) => [row.channel.id, row]));
	return ids.flatMap((id) => byId.get(id) ?? []);
}

export async function loadIptvGroups(allLanguages: boolean): Promise<ChannelGroup[]> {
	const [groups, pinned] = await Promise.all([
		getIptvGroups(allLanguages ? 'all' : undefined),
		getIptvFavouriteGroups()
	]);
	return iptvGroups(groups, pinned);
}

export async function loadIptv({ group, q, allLanguages }: LiveQuery): Promise<LiveData> {
	const now = Date.now();
	const w = opening(now);
	const browsing = !group && !q;
	const list = (offset: number, limit: number) =>
		getIptvChannels({
			enabled: true,
			// Events and always-on channels have their own sections; a group or a search has it all.
			kind: browsing ? 'channel' : undefined,
			category: group || undefined,
			search: q || undefined,
			language: allLanguages ? 'all' : undefined,
			limit,
			offset
		});
	const [first, favourites, recent] = await Promise.all([
		must(list(0, PAGE)),
		must(getIptvEpgFavourites({ from: iso(w.from), to: iso(w.to) })),
		browsing
			? must(
					getIptvHistory(RECENT).then((h) =>
						iptvRows(
							h.map((e) => e.channel_id),
							w.from,
							w.to
						)
					)
				)
			: []
	]);
	const feed: GuideFeed = {
		channels: async (offset, limit) => {
			const r = await list(offset, limit);
			return { items: r.items.map(fromInfo), total: r.total };
		},
		programmes: iptvRows
	};
	const store = new GuideStore(feed, {
		channels: first.items.map(fromInfo),
		total: first.total
	});
	// Started here rather than when the first rows mount, which is a render later.
	store.want({ from: 0, to: 20 }, w);
	const mine = fromIptv(favourites.grid);
	const favouriteIds = mine.map((r) => r.channel.id);
	const rows = [...mine, ...recent.filter((r) => !favouriteIds.includes(r.channel.id))];
	const channels = rows.map((r) => r.channel);
	return {
		source: 'iptv',
		store,
		favouriteIds,
		yours:
			browsing && rows.length
				? new GuideStore(
						{
							channels: async () => ({ items: channels, total: channels.length }),
							programmes: iptvRows
						},
						{ channels, total: channels.length, rows, window: w }
					)
				: null,
		groups: loadIptvGroups(allLanguages),
		hits: q ? must(searchIptvEpg(q, { from: iso(now), limit: 50 })).then(hitsFromIptvSearch) : null
	};
}
