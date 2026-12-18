import type { AuthorInput } from '#lib/api/index.js';
import type { Book } from '#lib/api/types.js';

export interface EditForm {
	title: string;
	authors: string;
	series: string;
	seriesIndex: string;
	publisher: string;
	pubdate: string;
	language: string;
	genres: string;
	description: string;
}

const list = (s: string) =>
	s
		.split(',')
		.map((x) => x.trim())
		.filter(Boolean);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The PATCH body for what changed, or null when the form is invalid or
 *  unchanged. Unchanged authors are not resent, so their provider links stay.
 *  The API keeps the stored value when a text field comes in empty
 *  (normalize_optional_string(..).or(existing)), so an emptied field is not
 *  sent rather than pretending to clear it. */
export function editPayload(f: EditForm, book: Book) {
	const title = f.title.trim();
	if (!title) return null;
	const idx = f.seriesIndex.trim() === '' ? null : Number(f.seriesIndex);
	if (idx !== null && !Number.isFinite(idx)) return null;

	const out: {
		title?: string;
		authors?: AuthorInput[];
		series_name?: string;
		series_index?: number;
		publisher?: string;
		pubdate?: string;
		language?: string;
		genres?: string[];
		description?: string;
	} = {};
	const changed = (v: string, was: string | null | undefined) => {
		const t = v.trim();
		return t && t !== (was ?? '') ? t : undefined;
	};
	if (title !== book.title) out.title = title;
	const authors = list(f.authors);
	if (
		authors.length &&
		!same(
			authors,
			book.authors.map((a) => a.name)
		)
	)
		out.authors = authors.map((name) => ({ name }));
	const series = f.series.trim();
	if (series && (series !== book.series_name || idx !== (book.series_index ?? null))) {
		out.series_name = series;
		if (idx !== null) out.series_index = idx;
	}
	const set = <K extends 'publisher' | 'pubdate' | 'language' | 'description'>(
		k: K,
		v: string | undefined
	) => {
		if (v !== undefined) out[k] = v;
	};
	set('publisher', changed(f.publisher, book.publisher));
	set('pubdate', changed(f.pubdate, book.pubdate?.slice(0, 10)));
	set('language', changed(f.language, book.language));
	set('description', changed(f.description, book.description));
	const genres = list(f.genres);
	if (!same(genres, book.genres ?? [])) out.genres = genres;
	return Object.keys(out).length ? out : null;
}
