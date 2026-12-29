import { day, drop, int, list, text } from '#lib/media/fields.js';

export type NewKind = 'movie' | 'tv' | 'book';

export interface NewTitleForm {
	title: string;
	/** A year for movies and shows, a publication date for books. */
	year: string;
	description: string;
	/** Books only, comma separated. */
	authors: string;
}

/** Create body for a movie or show made by hand, or null without a title. */
export function videoTitlePayload(f: NewTitleForm) {
	const title = text(f.title);
	return title
		? drop({ title, year: int(f.year), description: text(f.description), genres: [] as string[] })
		: null;
}

export function bookTitlePayload(f: NewTitleForm) {
	const title = text(f.title);
	if (!title) return null;
	const authors = list(f.authors).map((name) => ({ name }));
	return drop({
		title,
		pubdate: day(f.year),
		description: text(f.description),
		authors: authors.length ? authors : undefined
	});
}
