import { loadList } from '#lib/library/list/section.js';
import { audiobooks } from '#lib/books/list.js';

export const load = ({ url }) => loadList(audiobooks, url);
