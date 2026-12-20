import { loadSeason } from '#lib/tv/load.js';

export const load = ({ params }) => loadSeason(params.id);
