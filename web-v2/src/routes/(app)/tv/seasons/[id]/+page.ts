import { getSeason, getTvShow } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load({ params }) {
	const season = await must(getSeason(params.id));
	const show = await must(getTvShow(season.show_id));
	return { season, show };
}
