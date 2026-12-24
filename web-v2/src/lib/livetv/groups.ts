import type { IptvGroup } from '#lib/api/types.js';
import type { GuideChannel } from './guide.js';

export interface ChannelGroup {
	id: string;
	/** What goes in the address. */
	value: string;
	label: string;
	count: number;
	/** Null where groups can't be pinned (antenna networks). */
	pinned: boolean | null;
}

/** The antenna channels marked as favourites, picked like a network. */
export const FAVOURITES = 'favourites';

export function networkGroups(channels: GuideChannel[], favourites: number): ChannelGroup[] {
	const counts = new Map<string, number>();
	for (const c of channels) if (c.group) counts.set(c.group, (counts.get(c.group) ?? 0) + 1);
	const networks = [...counts]
		.map(([n, count]) => ({ id: n, value: n, label: n, count, pinned: null }))
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
	if (!favourites) return networks;
	const label = 'Favourite channels';
	return [
		{ id: FAVOURITES, value: FAVOURITES, label, count: favourites, pinned: null },
		...networks
	];
}

/** Pinned groups first, each half in the order the server keeps. Empty and switched-off ones go. */
export function iptvGroups(groups: IptvGroup[], pinned: string[]): ChannelGroup[] {
	const out = groups
		.filter((g) => g.enabled && g.channel_count > 0)
		.map((g) => ({
			id: g.id,
			value: g.slug,
			label: g.name,
			count: g.channel_count,
			pinned: pinned.includes(g.id)
		}));
	return [...out.filter((g) => g.pinned), ...out.filter((g) => !g.pinned)];
}

/** Every typed word has to appear, in any order: "uk sport" finds "UK | Sports". */
export function findGroups(groups: ChannelGroup[], query: string): ChannelGroup[] {
	const words = query.toLowerCase().split(/\s+/).filter(Boolean);
	if (!words.length) return groups;
	return groups.filter((g) => {
		const label = g.label.toLowerCase();
		return words.every((w) => label.includes(w));
	});
}
