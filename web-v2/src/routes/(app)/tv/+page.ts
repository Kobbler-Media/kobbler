import { getTvShowAvailableLetters, getTvShowGenres, getTvShows } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { apiFilters, apiParams, canJump, parseListState } from '#lib/tv/list.js';

export async function load({ url }) {
	const state = parseListState(url.searchParams);
	const { status, genre } = apiFilters(state);
	const [page, letters, genres] = await Promise.all([
		must(getTvShows(apiParams(state))),
		canJump(state) ? must(getTvShowAvailableLetters({ status, genre })) : Promise.resolve([]),
		must(getTvShowGenres())
	]);
	return { state, page, letters, genres };
}
