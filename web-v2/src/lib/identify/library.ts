import { getBooks } from '#lib/api/books.js';
import type { ManualCandidate } from '#lib/api/media-roots.js';
import { getMovies } from '#lib/api/movies.js';
import { getSportsLeagues } from '#lib/api/sports.js';
import { getTvShows } from '#lib/api/tv.js';
import type { MediaRoot } from '#lib/api/types.js';

/** A title kobbler already has. */
export interface LibraryTitle {
	library_id: string;
	title: string;
	year: number | null;
	poster_url: string | null;
	byline?: string;
	/** Books only: the formats it has a file in. */
	formats?: string[];
}

export const isLibraryTitle = (t: LibraryTitle | ManualCandidate): t is LibraryTitle =>
	'library_id' in t;

const LIMIT = 30;

export async function searchLibrary(
	type: MediaRoot['media_type'],
	search: string
): Promise<LibraryTitle[]> {
	const q = { search, limit: LIMIT };
	if (type === 'book' || type === 'audiobook')
		return (await getBooks(q)).items.map((b) => ({
			library_id: b.id,
			title: b.title,
			year: Number(b.pubdate?.slice(0, 4)) || null,
			poster_url: b.cover_url,
			byline: b.authors.map((a) => a.name).join(', '),
			formats: b.formats
		}));
	const find = type === 'movie' ? getMovies : type === 'sport' ? getSportsLeagues : getTvShows;
	return (await find(q)).items.map((t) => ({
		library_id: t.id,
		title: t.title,
		year: t.year,
		poster_url: t.poster_url
	}));
}

/** Library search matches titles only, so a year read from a file name would hide the title. */
export function withoutYear(query: string): string {
	return query.trim().replace(/\s+\(?(?:19|20)\d{2}\)?$/, '');
}

/** AUDIOBOOK_EXTENSIONS in crates/media/src/file_types.rs: a book keeps every audio file, but one file of any other format. */
const AUDIO = ['M4B', 'M4A', 'MP3', 'FLAC', 'OGG', 'OPUS'];

/** Formats where a new file would take the place of another. */
export function formatClash(fileNames: string[], formats: string[]): string[] {
	const taken = new Set(formats.map((f) => f.toUpperCase()));
	const clash = new Set<string>();
	for (const name of fileNames) {
		const format = name.split('.').pop()!.toUpperCase();
		if (AUDIO.includes(format)) continue;
		if (taken.has(format)) clash.add(format);
		taken.add(format);
	}
	return [...clash];
}
