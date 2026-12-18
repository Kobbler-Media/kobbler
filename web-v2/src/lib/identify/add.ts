import {
	createBook,
	createMovie,
	createTvShow,
	refreshMovieMetadata,
	refreshTvShowMetadata
} from '#lib/api/index.js';
import { route } from '#lib/shell/link.js';
import type { Selection } from './pick.js';

/** Details from the chosen source, every linked provider's id. Books land as wanted: there is no file yet. */
export function createBody(s: Selection) {
	const p = s.primary;
	const base = { title: p.title, description: p.description, identifiers: s.identifiers };
	if (s.kind === 'book' || s.kind === 'audiobook')
		return {
			...base,
			authors: s.primary.authors.map((name) => ({ name })),
			cover_url: p.art,
			want: true
		};
	return { ...base, year: p.year, poster_url: p.art };
}

/** Adds the picked title, or opens it when it is already in the library; resolves to its page. */
export async function addSelection(s: Selection): Promise<string> {
	if (s.kind === 'movie') {
		if (s.libraryId) return route('/movies/[id]', { id: s.libraryId });
		const { id } = await createMovie(createBody(s));
		// The search hit carries no genres, backdrop or cast; enrichment fills them from the stored ids.
		await refreshMovieMetadata(id);
		return route('/movies/[id]', { id });
	}
	if (s.kind === 'tv') {
		if (s.libraryId) return route('/tv/[id]', { id: s.libraryId });
		const { id } = await createTvShow(createBody(s));
		await refreshTvShowMetadata(id);
		return route('/tv/[id]', { id });
	}
	return route('/books/[id]', {
		id: (await createBook(createBody(s) as Parameters<typeof createBook>[0])).id
	});
}
