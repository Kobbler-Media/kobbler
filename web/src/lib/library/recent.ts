import { link } from '#lib/shell/link.js';

/** The whole list behind a "Recently added" row. Those rows hold titles with files, newest file
 *  first. A show counts by its newest episode, which only the file dates tell. */
export const recentList = {
	movies: () => link('/movies', { filter: 'library', sort: 'created_at' }),
	tv: () => link('/tv', { filter: 'library', sort: 'file_date_desc' }),
	books: () => link('/books', { filter: 'library', sort: 'created_at' }),
	audiobooks: () => link('/audiobooks', { filter: 'library', sort: 'created_at' })
};
