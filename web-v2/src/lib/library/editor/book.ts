import type { AuthorInput, MetadataResult } from '#lib/api/index.js';
import { day, list } from '#lib/media/fields.js';
import { ISBN } from '#lib/books/identifiers.js';
import type { Values } from './sources.js';

/** A match in the shape the book and audiobook edit forms hold, the cover as a URL. */
export function bookValues(r: MetadataResult): Values {
	return {
		title: r.title ?? '',
		authors: r.authors.join(', '),
		series: r.series ?? '',
		seriesIndex: r.series_index == null ? '' : String(r.series_index),
		publisher: r.publisher ?? '',
		pubdate: day(r.publish_date) ?? '',
		language: r.language ?? '',
		genres: r.subjects ?? [],
		description: r.description ?? '',
		cover: r.cover_url ?? null
	};
}

/** The book's identifiers with each linked match's ids, the first match winning a clash; null when
 *  nothing changes. Matches nobody has `chosen` are guesses, so they only fill gaps. */
export function bookLinks(
	current: Record<string, string>,
	linked: MetadataResult[],
	chosen: boolean
): Record<string, string> | null {
	const next: Record<string, string> = { ...current };
	const given = new Set<string>();
	let changed = false;
	const put = (k: string, v: string | null | undefined) => {
		if (!v || given.has(k)) return;
		given.add(k);
		if (next[k] === v || (next[k] && !chosen)) return;
		next[k] = v;
		changed = true;
	};
	for (const r of linked) {
		put(r.provider, r.external_id);
		for (const [k, v] of Object.entries(r.identifiers ?? {})) put(k, v);
		const isbn = r.isbn?.replace(/-/g, '');
		if (isbn && ISBN.test(isbn)) put(isbn.length === 13 ? 'isbn13' : 'isbn10', isbn);
	}
	return changed ? next : null;
}

export interface BookExtras {
	authors?: AuthorInput[];
	series_hardcover_id?: string;
	page_count?: number;
	rating?: number;
	rating_count?: number | null;
}

/** What a match knows that the form doesn't show: provider ids for authors and series taken
 *  from it, so later refreshes link up, and a page count or rating the book lacks. */
export function bookExtras(
	form: { authors: string; series: string },
	linked: MetadataResult[],
	book: { page_count: number | null; rating: number | null }
): BookExtras {
	const out: BookExtras = {};
	const authors = list(form.authors);
	const byAuthors = linked.find(
		(r) => r.authors_with_ids?.length && r.authors.join('|') === authors.join('|')
	);
	if (byAuthors)
		out.authors = authors.map((name, i) =>
			byAuthors.authors_with_ids?.[i]?.provider_id
				? { name, hardcover_id: byAuthors.authors_with_ids[i].provider_id }
				: { name }
		);
	const bySeries = linked.find((r) => r.series_provider_id && r.series === form.series.trim());
	if (bySeries?.series_provider_id) out.series_hardcover_id = bySeries.series_provider_id;
	const pages = linked.find((r) => r.page_count)?.page_count;
	if (pages && !book.page_count) out.page_count = pages;
	const rated = linked.find((r) => r.rating != null);
	if (rated?.rating != null && book.rating == null) {
		out.rating = rated.rating;
		out.rating_count = rated.rating_count;
	}
	return out;
}

/** "Dune · Frank Herbert · 1965" for a result row. */
export function resultLine(r: MetadataResult): string {
	const year = r.publish_date?.match(/\d{4}/)?.[0];
	return [
		r.authors.join(', '),
		year,
		r.series ? `${r.series}${r.series_index != null ? ` #${r.series_index}` : ''}` : ''
	]
		.filter(Boolean)
		.join(' · ');
}
