import type { AudiobookDetailsPatch } from '#lib/api/audiobooks.js';
import type { Book } from '#lib/api/types.js';

export interface DetailsForm {
	title: string;
	authors: string;
	narrator: string;
	abridged: boolean;
	series: string;
	seriesIndex: string;
	publisher: string;
	pubdate: string;
	genres: string;
	description: string;
}

const list = (s: string) =>
	s
		.split(',')
		.map((x) => x.trim())
		.filter(Boolean);

export function formFor(b: Book): DetailsForm {
	return {
		title: b.title,
		authors: b.authors.map((a) => a.name).join(', '),
		narrator: b.narrator ?? '',
		abridged: b.is_abridged ?? false,
		series: b.series_name ?? '',
		seriesIndex: b.series_index == null ? '' : String(b.series_index),
		publisher: b.publisher ?? '',
		pubdate: b.pubdate?.slice(0, 10) ?? '',
		genres: (b.genres ?? []).join(', '),
		description: b.description ?? ''
	};
}

/** The PATCH body, or the reason the form can't be saved. */
export function patchFrom(f: DetailsForm): AudiobookDetailsPatch | string {
	const title = f.title.trim();
	if (!title) return 'A title is needed.';
	const idx = f.seriesIndex.trim();
	const seriesIndex = idx ? Number(idx) : null;
	if (seriesIndex !== null && !isFinite(seriesIndex)) return 'The series number must be a number.';
	return {
		title,
		authors: list(f.authors).map((name) => ({ name })),
		narrator: f.narrator.trim(),
		is_abridged: f.abridged,
		series_name: f.series.trim() || null,
		series_index: f.series.trim() ? seriesIndex : null,
		publisher: f.publisher.trim(),
		pubdate: f.pubdate.trim(),
		genres: list(f.genres),
		description: f.description.trim()
	};
}
