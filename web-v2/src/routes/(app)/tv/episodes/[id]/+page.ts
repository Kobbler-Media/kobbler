import {
	getEpisode,
	getEpisodeCast,
	getEpisodeFiles,
	getEpisodeTracks,
	getEpisodeWatchState,
	getNextEpisode,
	getSeason,
	getTvShow
} from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load({ params }) {
	const episode = await must(getEpisode(params.id));
	const [season, files, watch, cast, tracks, next] = await Promise.all([
		must(getSeason(episode.season_id)),
		must(getEpisodeFiles(params.id)),
		getEpisodeWatchState(params.id).catch(() => null),
		getEpisodeCast(params.id).catch(() => null),
		getEpisodeTracks(params.id).catch(() => null),
		must(getNextEpisode(params.id))
	]);
	const show = await must(getTvShow(season.show_id));
	return { episode, season, show, files, watch, cast, tracks, next };
}
