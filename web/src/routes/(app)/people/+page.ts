import { loadList } from '#lib/library/list/section.js';
import { people } from '#lib/library/peopleList.js';

export const load = ({ url }) => loadList(people, url);
