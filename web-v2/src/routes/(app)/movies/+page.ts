import { loadList } from '#lib/library/list/section.js';
import { movies } from '#lib/library/movieList.js';

export const load = ({ url }) => loadList(movies, url);
