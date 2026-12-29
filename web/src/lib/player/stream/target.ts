import * as api from '#lib/api/index.js';
import { maybe } from '#lib/api/load.js';
import { parseDiscoverDetail, showSpec, type DiscoverTitle } from '#lib/library/discoverDetail.js';
import { episodeSubtitle, type PlayMeta } from '../meta.js';
import type { PlayRequest } from '../request.js';
import type { StreamTarget } from './source.svelte.js';

type Debrid = NonNullable<PlayRequest['debrid']>;

/** A library movie or episode without a file. */
export function libraryTarget(req: PlayRequest): StreamTarget {
	const episode = req.kind !== 'movie';
	return {
		mediaType: episode ? 'episode' : 'movie',
		mediaId: req.id,
		search: episode ? { episode_id: req.id } : { movie_id: req.id }
	};
}

/** A Discover title: searched by its ids, added to the library by the first resolve. */
export function discoverTarget(req: PlayRequest, d: Debrid, t: DiscoverTitle): StreamTarget {
	const episode = req.kind === 'episode' && d.season !== null && d.episode !== null;
	const tmdb = t.identifiers.tmdb_id ? Number(t.identifiers.tmdb_id) : undefined;
	return {
		mediaType: episode ? 'episode' : 'movie',
		mediaId: null,
		search: {
			title: t.title,
			year: t.year ?? undefined,
			imdb_id: t.identifiers.imdb_id,
			tmdb_id: Number.isFinite(tmdb) ? tmdb : undefined,
			media_type: episode ? 'tv' : 'movie',
			...(episode ? { season: d.season!, episode: d.episode! } : {})
		},
		autoCreate: {
			...showSpec(t),
			...(episode
				? {
						provider: d.discover!,
						provider_id: req.id,
						season_number: d.season!,
						episode_number: d.episode!
					}
				: {})
		},
		estimatedDuration: t.runtime ? t.runtime * 60 : undefined
	};
}

/** What to search for the streams of a title before it plays. `title` is for one from Discover. */
export function targetFor(req: PlayRequest, title: DiscoverTitle | null): StreamTarget {
	return req.debrid?.discover && title
		? discoverTarget(req, req.debrid, title)
		: libraryTarget(req);
}

export async function discoverMeta(req: PlayRequest, d: Debrid): Promise<PlayMeta> {
	const tv = req.kind === 'episode';
	const [detail, season] = await Promise.all([
		api.getDiscoverDetail(tv ? 'tv' : 'movie', d.discover!, req.id),
		tv && d.season !== null
			? maybe(api.getDiscoverSeason(d.discover!, req.id, d.season))
			: Promise.resolve(undefined)
	]);
	const t = parseDiscoverDetail(detail);
	const ep = season?.episodes.find((e) => e.episode_number === d.episode);
	return {
		title: t.title,
		subtitle: tv
			? episodeSubtitle(
					d.season !== null ? String(d.season) : null,
					d.episode !== null ? String(d.episode) : null,
					ep?.title
				)
			: null,
		art: ep?.still_url ?? t.backdropUrl,
		poster: t.posterUrl,
		saved: null,
		seasonId: null,
		showId: null,
		stream: discoverTarget(req, d, t)
	};
}
