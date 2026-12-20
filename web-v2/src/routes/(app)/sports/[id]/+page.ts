import { loadShow } from '#lib/tv/load.js';

export const load = ({ params }) => loadShow(params.id);
