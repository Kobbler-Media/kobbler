import { loadList } from '#lib/library/list/section.js';
import { leagues } from '#lib/sports/leagues.js';

export const load = ({ url }) => loadList(leagues, url);
