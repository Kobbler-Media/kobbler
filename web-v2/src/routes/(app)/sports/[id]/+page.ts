import { getSportsLeague, getSportsLeagueSeasons } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load({ params }) {
	const [league, seasons] = await Promise.all([
		must(getSportsLeague(params.id)),
		must(getSportsLeagueSeasons(params.id, { limit: 200, sort: 'desc' }))
	]);
	return { league, seasons: seasons.items, totalSeasons: seasons.total_count };
}
