import type { Movie } from '#lib/api/types.js';
import { day, drop, int, list, text, titlesList } from '#lib/media/fields.js';

export interface MovieForm {
	title: string;
	sort_title: string;
	original_title: string;
	year: string;
	release_date: string;
	content_rating: string;
	runtime: string;
	genres: string;
	description: string;
	alternate_titles: string[];
}

export function movieForm(m: Movie): MovieForm {
	return {
		title: m.title,
		sort_title: m.sort_title ?? '',
		original_title: m.original_title ?? '',
		year: m.year?.toString() ?? '',
		release_date: m.release_date?.slice(0, 10) ?? '',
		content_rating: m.content_rating ?? '',
		runtime: m.runtime?.toString() ?? '',
		genres: m.genres?.join(', ') ?? '',
		description: m.description ?? '',
		alternate_titles: m.alternate_titles ?? []
	};
}

/** PATCH body: blank fields are left out, since the API keeps the stored value for a missing field. */
export function moviePatch(f: MovieForm) {
	return drop({
		title: text(f.title),
		sort_title: text(f.sort_title),
		original_title: text(f.original_title),
		year: int(f.year),
		release_date: day(f.release_date),
		content_rating: text(f.content_rating),
		runtime: int(f.runtime),
		genres: list(f.genres),
		description: text(f.description),
		alternate_titles: titlesList(f.alternate_titles)
	});
}
