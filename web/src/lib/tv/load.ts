import {
	getEpisode,
	getEpisodeFiles,
	getEpisodeTracks,
	getEpisodeWatchState,
	getSeason,
	getTvShow,
	getTvShowRating,
	type EpisodeCastResponse
} from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { loadTitleExtras } from '#lib/library/titleExtras.js';

export async function loadShow(id: string) {
	const [show, rating] = await Promise.all([
		must(getTvShow(id)),
		getTvShowRating(id).catch(() => ({ rating: null }))
	]);
	const online = loadTitleExtras('tv', show.identifiers.tmdb_id);
	return { show, rating: rating.rating, online };
}

export async function loadSeason(id: string) {
	const season = await must(getSeason(id));
	const show = await must(getTvShow(season.show_id));
	return { season, show };
}

/** `cast` can need a trip to the metadata source, so the page doesn't wait for it. */
export async function loadEpisode(id: string, cast: Promise<EpisodeCastResponse | null>) {
	const tracks = getEpisodeTracks(id).catch(() => null);
	const [place, files, watch] = await Promise.all([
		placeOf(id),
		must(getEpisodeFiles(id)),
		getEpisodeWatchState(id).catch(() => null)
	]);
	return { ...place, files, watch, cast, tracks };
}

async function placeOf(id: string) {
	const episode = await must(getEpisode(id));
	return { episode, ...(await loadSeason(episode.season_id)) };
}

export type ShowData = Awaited<ReturnType<typeof loadShow>>;
export type SeasonData = Awaited<ReturnType<typeof loadSeason>>;
export type EpisodeData = Awaited<ReturnType<typeof loadEpisode>>;
