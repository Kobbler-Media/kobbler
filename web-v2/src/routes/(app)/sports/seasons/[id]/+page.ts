import { getSportsLeague, getSportsSeason } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load({ params }) {
	const season = await must(getSportsSeason(params.id));
	const league = await must(getSportsLeague(season.show_id));
	return { season, league };
}
