import { loadList } from '#lib/library/list/section.js';
import { authors } from '#lib/books/collections.js';

export const load = ({ url }) => loadList(authors, url);
