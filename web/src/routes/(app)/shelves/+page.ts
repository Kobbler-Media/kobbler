import { loadList } from '#lib/library/list/section.js';
import { shelves } from '#lib/books/collections.js';

export const load = ({ url }) => loadList(shelves, url);
