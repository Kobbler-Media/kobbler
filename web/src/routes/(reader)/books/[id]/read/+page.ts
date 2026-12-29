import { getBook, getReaderProgress, getReadingData } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { isTracking } from '#lib/books/reader/progress.js';

export async function load({ params, url }) {
	const tracking = isTracking(params.id);
	const [book, saved, reading] = await Promise.all([
		must(getBook(params.id)),
		tracking ? getReaderProgress(params.id).catch(() => null) : Promise.resolve(null),
		getReadingData(params.id).catch(() => null)
	]);
	return {
		book,
		tracking,
		finished: reading?.status === 'finished',
		startCfi: url.searchParams.get('cfi') ?? saved?.cfi ?? null,
		format: url.searchParams.get('format') ?? undefined
	};
}
