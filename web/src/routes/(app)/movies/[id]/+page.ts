import {
	getMovie,
	getMovieExtras,
	getMovieFiles,
	getMovieTracks,
	getMovieWatchState
} from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load({ params }) {
	const extras = getMovieExtras(params.id).catch(() => []);
	const tracks = getMovieTracks(params.id).catch(() => null);
	const [movie, files, watch] = await Promise.all([
		must(getMovie(params.id)),
		getMovieFiles(params.id).catch(() => []),
		getMovieWatchState(params.id).catch(() => null)
	]);
	return { movie, files, watch, extras, tracks };
}
