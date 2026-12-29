import { getBook, getReadingData, getSeriesBooks } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load({ params }) {
	const book = await must(getBook(params.id));
	const [reading, series] = await Promise.all([
		getReadingData(params.id).catch(() => null),
		book.series_id ? getSeriesBooks(book.series_id).catch(() => []) : Promise.resolve([])
	]);
	return { book, reading, series };
}
