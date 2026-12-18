import {
	getMovie,
	getMovieExtras,
	getMovieFiles,
	getMovieTracks,
	getMovieWatchState
} from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load({ params }) {
	const [movie, files, watch, extras, tracks] = await Promise.all([
		must(getMovie(params.id)),
		getMovieFiles(params.id).catch(() => []),
		getMovieWatchState(params.id).catch(() => null),
		getMovieExtras(params.id).catch(() => []),
		getMovieTracks(params.id).catch(() => null)
	]);
	return { movie, files, watch, extras, tracks };
}
