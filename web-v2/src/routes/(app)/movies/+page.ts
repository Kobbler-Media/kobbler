import { getMovieAvailableLetters, getMovies } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { movieListParams, readMovieQuery } from '#lib/library/movieList.js';

export async function load({ url, depends }) {
	depends('kob:movies');
	const q = readMovieQuery(url.searchParams);
	const [page, letters] = await Promise.all([
		must(getMovies(movieListParams(q))),
		getMovieAvailableLetters().catch(() => [] as string[])
	]);
	return { q, page, letters };
}
