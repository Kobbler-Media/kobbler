import { getTvShow, getTvShowRating } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load({ params }) {
	const [show, rating] = await Promise.all([
		must(getTvShow(params.id)),
		getTvShowRating(params.id).catch(() => ({ rating: null }))
	]);
	return { show, rating: rating.rating };
}
