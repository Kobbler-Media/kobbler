import * as api from '#lib/api/index.js';
import { maybe } from '#lib/api/load.js';
import { formatRuntime, joinMeta } from '#lib/media/format.js';
import type { AdRules } from './prompt.js';
import { forLibrary, type PlayRequest } from './request.js';
import type { StreamTarget } from './stream/source.svelte.js';
import { discoverMeta, libraryTarget } from './stream/target.js';

export interface PlayMeta {
	title: string;
	subtitle: string | null;
	/** Wide art for the start screen and the cast receiver. */
	art: string | null;
	poster: string | null;
	/** The title as its own artwork. */
	logo?: string | null;
	/** What to say under a title that has no subtitle: the year and length of a film. */
	facts?: string;
	/** A recording's own rules for its ad breaks. */
	ads?: AdRules;
	saved: { position: number | null; watched: boolean | null } | null;
	seasonId: string | null;
	showId: string | null;
	/** False when the library knows the title but holds no file of it. */
	hasFile?: boolean;
	/** Set when the title plays from the debrid service instead of a file. */
	stream?: StreamTarget;
}

export function episodeSubtitle(
	season: string | null | undefined,
	episode: string | null | undefined,
	title: string | null | undefined
): string {
	const num = (v: string | null | undefined) => (v ?? '').replace(/^0+(?=\d)/, '');
	return [season ? `S${num(season)}` : null, episode ? `E${num(episode)}` : null, title || null]
		.filter(Boolean)
		.join(' · ');
}

const none = { saved: null, seasonId: null, showId: null } as const;

async function movie(id: string, extra: PlayRequest['extra']): Promise<PlayMeta> {
	const [m, watch, extras] = await Promise.all([
		api.getMovie(id),
		extra ? Promise.resolve(null) : maybe(api.getMovieWatchState(id)),
		extra ? maybe(api.getMovieExtras(id)) : Promise.resolve(undefined)
	]);
	const x = extra ? extras?.find((e) => e.disc_playlist === extra.playlist) : undefined;
	return {
		...none,
		hasFile: m.is_in_library ?? undefined,
		title: m.title,
		subtitle: extra ? (x?.name ?? (x?.kind === 'trailer' ? 'Trailer' : 'Extra')) : null,
		art: m.backdrop_url,
		poster: m.poster_url,
		logo: extra ? null : m.logo_url,
		facts: joinMeta(m.year, formatRuntime(m.runtime), m.content_rating),
		saved: watch
			? { position: watch.position_seconds, watched: watch.watched }
			: extra
				? null
				: { position: m.watch_position_seconds ?? null, watched: m.watched ?? null }
	};
}

async function episode(id: string, event: boolean): Promise<PlayMeta> {
	const [ep, watch] = await Promise.all([
		event ? api.getSportsEvent(id) : api.getEpisode(id),
		maybe(api.getEpisodeWatchState(id))
	]);
	const season = await api.getSeason(ep.season_id);
	const show = await api.getTvShow(season.show_id);
	return {
		hasFile: ep.is_in_library,
		title: show.title,
		subtitle: event
			? ep.title
			: episodeSubtitle(season.season_identifier, ep.episode_identifier, ep.title),
		art: ep.still_url ?? show.backdrop_url,
		poster: show.poster_url,
		saved: {
			position: watch?.position_seconds ?? ep.watch_position_seconds ?? null,
			watched: watch?.watched ?? ep.watched ?? null
		},
		seasonId: ep.season_id,
		showId: season.show_id
	};
}

async function recording(req: PlayRequest): Promise<PlayMeta> {
	if (req.source === 'iptv') {
		const list = await api.getIptvRecordings();
		const r = list.find((x) => x.id === req.id);
		return { ...none, title: r?.title ?? 'Recording', subtitle: null, art: null, poster: null };
	}
	const r = await api.getRecordingForPlayback(req.id);
	return {
		...none,
		title: r.title,
		subtitle:
			[r.episode_number, r.episode_title, r.channel_name].filter(Boolean).join(' · ') || null,
		art: r.image_url,
		poster: null,
		ads: { posture: r.ad_posture ?? 'button', neverAuto: r.ad_skip_disabled ?? true }
	};
}

async function channel(id: string): Promise<PlayMeta> {
	const c = await api.getIptvChannel(id);
	return { ...none, title: c.name, subtitle: c.category, art: null, poster: c.icon_url };
}

export async function loadPlay(asked: PlayRequest): Promise<{ req: PlayRequest; meta: PlayMeta }> {
	if (asked.debrid?.discover) return { req: asked, meta: await discoverMeta(asked, asked.debrid) };
	const meta = await titleMeta(asked);
	const req = forLibrary(asked, meta.hasFile ?? true);
	return { req, meta: req.debrid ? { ...meta, stream: libraryTarget(req) } : meta };
}

function titleMeta(req: PlayRequest): Promise<PlayMeta> {
	switch (req.kind) {
		case 'movie':
		case 'extra':
			return movie(req.id, req.extra);
		case 'episode':
			return episode(req.id, false);
		case 'event':
			return episode(req.id, true);
		case 'recording':
			return recording(req);
		case 'channel':
			return channel(req.id);
	}
}
