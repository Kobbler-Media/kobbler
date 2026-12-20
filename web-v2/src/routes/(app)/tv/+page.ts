import { loadList } from '#lib/library/list/section.js';
import { shows } from '#lib/tv/list.js';

export const load = ({ url }) => loadList(shows, url);
