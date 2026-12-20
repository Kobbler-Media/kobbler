import { loadList } from '#lib/library/list/section.js';
import { books } from '#lib/books/list.js';

export const load = ({ url }) => loadList(books, url);
