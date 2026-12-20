import { getEpisodeCast } from '#lib/api/index.js';
import { loadEpisode } from '#lib/tv/load.js';

export const load = ({ params }) =>
	loadEpisode(
		params.id,
		getEpisodeCast(params.id).catch(() => null)
	);
