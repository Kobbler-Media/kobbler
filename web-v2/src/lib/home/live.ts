import {
	getIptvEpgFavourites,
	getIptvEvents,
	type IptvEvent,
	type IptvGrid
} from '#lib/api/iptv.js';
import { getLivetvFollowAirings, getLivetvOnNow } from '#lib/api/livetv.js';
import type { LivetvFollowAiring, LivetvOnNow } from '#lib/api/types.js';
import { eventNames, iptvAirings } from '#lib/livetv/events.js';
import { pickFavs, type Fav } from '#lib/livetv/favs.js';
import { airState, clock, dayLabel } from '#lib/livetv/guide.js';
import { watchChannelHref } from '#lib/livetv/links.js';
import type { HomeRow } from '#lib/media/discover.js';
import { joinMeta } from '#lib/media/format.js';
import type { Tile } from '#lib/media/tile.js';
import { link } from '#lib/shell/link.js';

/** What is on, for the rows Home adds once it is drawn. */
export interface LiveNow {
	airings: LivetvFollowAiring[];
	onNow: LivetvOnNow | null;
	events: IptvEvent[];
	channels: IptvGrid['grid'];
}

export interface LiveAsk {
	/** The aerial, which only managers may use. */
	tuner: boolean;
	iptv: boolean;
}

/** One list failing only leaves its own row out. */
export async function loadLiveNow(ask: LiveAsk): Promise<LiveNow | null> {
	if (!ask.tuner && !ask.iptv) return null;
	const [airings, onNow, events, favourites] = await Promise.all([
		getLivetvFollowAirings().then(
			(r) => r.items.filter((a) => (a.source === 'tuner' ? ask.tuner : ask.iptv)),
			() => []
		),
		ask.tuner ? getLivetvOnNow().catch(() => null) : null,
		ask.iptv
			? getIptvEvents().then(
					(r) => r.events,
					() => []
				)
			: [],
		ask.iptv
			? getIptvEpgFavourites().then(
					(r) => r.grid,
					() => []
				)
			: []
	]);
	return { airings, onNow, events, channels: favourites };
}

const when = (start: number, live: boolean, now: number) => {
	if (live) return 'On now';
	const day = dayLabel(start, now);
	return day === 'Today' ? clock(start) : `${day} ${clock(start)}`;
};

function tile(t: {
	key: string;
	href: string;
	title: string;
	channel?: string;
	when: string;
	live: boolean;
	image?: string | null;
	overview?: string | null;
}): Tile {
	const facts = joinMeta(t.when, t.channel);
	return {
		key: t.key,
		href: t.href,
		title: t.title,
		meta: facts,
		backdrop: t.image,
		spot: {
			eyebrow: t.live ? 'On now' : 'Coming up',
			facts,
			overview: t.overview,
			action: t.live
				? { label: 'Watch', href: t.href, icon: 'play' }
				: { label: 'Open the guide', href: t.href }
		}
	};
}

function favTile(f: Fav, now: number): Tile {
	const live = airState(f.programme, now) === 'live';
	return tile({
		key: `l:${f.channel.id}:${f.programme.id}`,
		href: live
			? watchChannelHref('tuner', f.channel.id)
			: link('/livetv', { source: 'tuner', view: 'guide', channel: f.channel.id }),
		title: f.title,
		channel: f.channel.name,
		when: when(f.programme.start, live, now),
		live,
		image: f.programme.image,
		overview: f.programme.synopsis
	});
}

function followTile(a: LivetvFollowAiring, now: number): Tile {
	const start = a.start_time ? Date.parse(a.start_time) : now;
	const live = a.live || a.source === 'always_on';
	return tile({
		key: `i:${a.channel.id}:${a.start_time}`,
		href: live
			? watchChannelHref('iptv', a.channel.id)
			: link('/livetv', { source: 'iptv', view: 'guide', channel: a.channel.id }),
		title: a.sides.length ? a.sides.join(' v ') : a.title,
		channel: a.channel.name,
		when: when(start, live, now),
		live,
		image: a.image_url,
		overview: a.description
	});
}

function eventTile(e: IptvEvent, now: number): Tile {
	return tile({
		key: `i:${e.key}`,
		href: watchChannelHref('iptv', e.channels[0].id),
		title: eventNames(e).join(' v '),
		channel: e.competition ?? e.channels[0].name,
		when: when(Date.parse(e.starts_at), e.live, now),
		live: e.live
	});
}

function channelTile(row: IptvGrid['grid'][number], now: number): Tile {
	const on = row.programs.find(
		(p) => Date.parse(p.start_time) <= now && Date.parse(p.stop_time) > now
	);
	return tile({
		key: `c:${row.channel.id}`,
		href: watchChannelHref('iptv', row.channel.id),
		title: on?.title ?? row.channel.name,
		channel: row.channel.name,
		when: 'On now',
		live: true,
		image: on?.image_url,
		overview: on?.description
	});
}

const row = (key: string, title: string, tiles: Tile[], href: string): HomeRow[] =>
	tiles.length
		? [
				{
					key,
					title,
					shape: 'wide',
					tiles,
					badge: 'none',
					ends: [{ label: 'Open the guide', href }]
				}
			]
		: [];

export function liveRows(live: LiveNow, at: Date): HomeRow[] {
	const now = at.getTime();
	const favs = pickFavs(live.airings, live.onNow, now).map((f) => favTile(f, now));
	const follows = iptvAirings(live.airings);
	// A followed match is already among the follows.
	const matches = live.events.filter(
		(e) => e.live && e.followed && e.channels.length && !follows.some((a) => a.title === e.title)
	);
	const iptv = [
		...follows.map((a) => followTile(a, now)),
		...matches.map((e) => eventTile(e, now))
	];
	const guide = link('/livetv', { source: 'iptv', view: 'guide' });
	return [
		...row('live-tv', 'Live TV for you', favs, link('/livetv', { source: 'tuner' })),
		...row('iptv-follows', 'What you follow on IPTV', iptv, guide),
		...row(
			'iptv-channels',
			'Your IPTV channels',
			live.channels.map((c) => channelTile(c, now)),
			guide
		)
	];
}
