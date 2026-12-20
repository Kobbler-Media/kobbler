import { loadEpisode } from '#lib/tv/load.js';

export const load = ({ params }) => loadEpisode(params.id, Promise.resolve(null));
