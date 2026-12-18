import {
	getEpisodeWatchState,
	getSportsEvent,
	getSportsEventFiles,
	getSportsLeague,
	getSportsSeason
} from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load({ params }) {
	const [event, files, watch] = await Promise.all([
		must(getSportsEvent(params.id)),
		must(getSportsEventFiles(params.id)),
		must(getEpisodeWatchState(params.id))
	]);
	const season = await must(getSportsSeason(event.season_id));
	const league = await must(getSportsLeague(season.show_id));
	return { event, files, watch, season, league };
}
