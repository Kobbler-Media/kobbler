import { loadList } from '#lib/library/list/section.js';
import { series } from '#lib/books/collections.js';

export const load = ({ url }) => loadList(series, url);
