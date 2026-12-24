import * as api from '#lib/api/index.js';
import type { IptvFavourite, IptvHistoryEntry, IptvNowRow } from '#lib/api/iptv.js';
import type { LivetvNowRow } from '#lib/api/livetv.js';
import type { LivetvFollowAiring } from '#lib/api/types.js';
import { iptvAirings } from '../events.js';
import { airingProgramme, pickFavs } from '../favs.js';
import {
	airState,
	bareChannel,
	clock,
	dayLabel,
	duration,
	fromTuner,
	iptvProgramme,
	type GuideChannel,
	type GuideProgramme,
	type Source
} from '../guide.js';
import { shownName } from '../mark.js';

/** One line of the channel list. The id is the channel's; Favs can name one channel twice, so
 *  those lines carry their own key. */
export interface LiveRow {
	key: string;
	id: string;
	number: number | null;
	channel: GuideChannel;
	show: GuideProgramme | null;
	next: GuideProgramme | null;
	/** On air now, so picking it changes channel. */
	on: boolean;
	/** The guide has an entry for it, which is what a recording is made from. */
	recordable: boolean;
}

const HISTORY = 40;

function row(channel: GuideChannel, show: GuideProgramme | null, next: GuideProgramme | null) {
	return {
		key: channel.id,
		id: channel.id,
		number: channel.number,
		channel,
		show,
		next,
		on: true,
		recordable: show !== null
	};
}

export function tunerRows(items: LivetvNowRow[]): LiveRow[] {
	return items.map(({ channel, now, next }) => {
		const entries = [now, next].filter((e) => e !== null);
		const [r] = fromTuner([
			{ channel: { ...channel, alternate_ids: channel.alternate_ids ?? [] }, entries }
		]);
		return row(
			r.channel,
			r.programmes.find((p) => p.id === now?.id) ?? null,
			r.programmes.find((p) => p.id === next?.id) ?? null
		);
	});
}

/** Favourites in their own order, then whatever else was watched, latest first. */
export function yourChannels(
	favourites: IptvFavourite[],
	history: IptvHistoryEntry[],
	current: string
): string[] {
	const byOrder = favourites.toSorted((a, b) => a.display_order - b.display_order);
	const byTime = history.toSorted(
		(a, b) => Date.parse(b.last_watched_at) - Date.parse(a.last_watched_at)
	);
	return [...new Set([...byOrder, ...byTime].map((c) => c.channel_id).concat(current))];
}

/** A server from before `channel_ids` sends every channel, in its own order. */
export function iptvRows(ids: string[], items: IptvNowRow[]): LiveRow[] {
	const found = new Map(items.map((i) => [i.channel.id, i]));
	return ids.flatMap((id) => {
		const i = found.get(id);
		if (!i) return [];
		const c = i.channel;
		const channel: GuideChannel = {
			...bareChannel('iptv', c.id, c.name, c.icon_url),
			group: c.category ?? null,
			catchupDays: c.has_catchup ? (c.catchup_days ?? 0) : null
		};
		const show = i.current_program && iptvProgramme(i.current_program);
		return [row(channel, show, i.next_program ? iptvProgramme(i.next_program) : null)];
	});
}

export function rowOf(rows: LiveRow[], id: string | null): LiveRow | null {
	if (!id) return null;
	return rows.find((r) => r.id === id || r.channel.alternates.includes(id)) ?? null;
}

/** The list is read once a minute, so a show can end while it is on screen. */
export function rowAt(r: LiveRow, now: number): LiveRow {
	if (!r.on || !r.show || now < r.show.end) return r;
	const next = r.next && airState(r.next, now) === 'live' ? r.next : null;
	return { ...r, show: next, next: next ? null : r.next };
}

export function favRows(
	source: Source,
	rows: LiveRow[],
	airings: LivetvFollowAiring[],
	now: number
): LiveRow[] {
	const channelOf = (id: string, name: string, logo: string | null) =>
		rowOf(rows, id)?.channel ?? bareChannel(source, id, name, logo);
	const line = (c: GuideChannel, show: GuideProgramme, on: boolean): LiveRow => ({
		...row(c, show, on ? (rowOf(rows, c.id)?.next ?? null) : null),
		key: `fav:${c.id}:${show.id}`,
		on
	});
	if (source === 'tuner')
		return pickFavs(airings, null, now).map((f) =>
			line(
				channelOf(f.channel.id, f.channel.name, f.channel.logo),
				f.programme,
				airState(f.programme, now) === 'live'
			)
		);
	return iptvAirings(airings)
		.map((a) => {
			const c = a.channels[0] ?? a.channel;
			const show = airingProgramme(a);
			const on = a.live || !a.start_time;
			return {
				...line(channelOf(c.id, c.name, a.channel.logo_url), show, on),
				recordable: a.entry_id !== null
			};
		})
		.filter((r) => r.on || r.show!.start > now)
		.sort((a, b) => Number(b.on) - Number(a.on) || a.show!.start - b.show!.start);
}

/** The small print of a line: the part in colour, then the rest. */
export function rowNote(
	r: LiveRow,
	o: { current: boolean; fav: boolean; now: number }
): { mark: string; rest: string } {
	const { show, next } = r;
	if (o.fav) {
		const name = shownName(r.channel);
		if (r.on) return { mark: show ? 'On now' : '', rest: name };
		const day = dayLabel(show!.start, o.now);
		return { mark: '', rest: `${day === 'Today' ? '' : `${day} `}${clock(show!.start)}, ${name}` };
	}
	const mark = o.current ? 'Watching' : '';
	if (show) return { mark, rest: `${duration(show.end - o.now)} left` };
	if (mark) return { mark, rest: '' };
	return { mark, rest: nextLine(next) || 'Watch live' };
}

export const nextLine = (next: GuideProgramme | null | undefined): string =>
	next ? `Next ${clock(next.start)} ${next.title}` : '';

export async function loadTunerRows(): Promise<LiveRow[]> {
	return tunerRows((await api.getLivetvGuideNow()).items);
}

export async function loadIptvRows(current: string): Promise<LiveRow[]> {
	const [favourites, history] = await Promise.all([
		api.getIptvFavourites().catch(() => []),
		api.getIptvHistory(HISTORY).catch(() => [])
	]);
	const ids = yourChannels(favourites, history, current);
	return iptvRows(ids, (await api.getIptvNow(ids)).items);
}
