import { getBook } from '#lib/api/books.js';
import {
	getAudioPosition,
	getBookChapters,
	hasTranscript,
	listAudioFiles
} from '#lib/api/audiobooks.js';
import { must } from '#lib/api/load.js';

export async function load({ params }) {
	const [book, files, chapters, status, position] = await Promise.all([
		must(getBook(params.id)),
		must(listAudioFiles(params.id)),
		must(getBookChapters(params.id)),
		must(hasTranscript(params.id)),
		must(getAudioPosition(params.id))
	]);
	return { book, files, chapters, status, position };
}
