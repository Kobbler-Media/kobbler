import { route } from '#lib/shell/link.js';
import type { Book } from '#lib/api/types.js';
import { isActivelyWanted } from '#lib/media/status.js';
import type { Tile } from '#lib/media/tile.js';

const AUDIO = new Set(['MP3', 'M4B', 'M4A', 'AAC', 'OGG', 'OPUS', 'FLAC', 'WAV']);

export function authorNames(b: Pick<Book, 'authors'>): string {
	return (b.authors ?? []).map((a) => a.name).join(', ');
}

/** Formats the web reader can open: anything that isn't an audio file. */
export function readableFormats(formats: string[] | null | undefined): string[] {
	return (formats ?? []).filter((f) => !AUDIO.has(f.toUpperCase()));
}

/** "2", "2.5": series positions are floats in the API. */
export function seriesIndex(i: number | null | undefined): string {
	if (i == null) return '';
	return Number.isInteger(i) ? String(i) : String(Math.round(i * 100) / 100);
}

export function seriesLabel(
	name: string | null | undefined,
	index: number | null | undefined
): string {
	if (!name) return '';
	return index == null ? name : `${name}, book ${seriesIndex(index)}`;
}

/** The cover changes in place on upload; updated_at busts the browser cache. */
export function bookCover(b: Pick<Book, 'cover_url' | 'updated_at'>): string | null {
	if (!b.cover_url) return null;
	return b.updated_at ? `${b.cover_url}?t=${encodeURIComponent(b.updated_at)}` : b.cover_url;
}

export function bookStatus(b: Pick<Book, 'is_in_library' | 'want_status'>): Tile['status'] {
	if (b.is_in_library !== false) return 'library';
	if (isActivelyWanted(b.want_status)) return 'wanted';
	return undefined;
}

export function bookTile(b: Book, meta: 'author' | 'series' = 'author'): Tile {
	const sub =
		meta === 'series' && b.series_index != null
			? `Book ${seriesIndex(b.series_index)}`
			: authorNames(b);
	return {
		key: `b:${b.id}`,
		href: route('/books/[id]', { id: b.id }),
		title: b.title,
		meta: sub || undefined,
		poster: bookCover(b),
		status: bookStatus(b)
	};
}

/** Series order, unnumbered books last by title. */
export function bySeriesIndex(a: Book, b: Book): number {
	const ai = a.series_index ?? Number.POSITIVE_INFINITY;
	const bi = b.series_index ?? Number.POSITIVE_INFINITY;
	return ai === bi ? a.title.localeCompare(b.title) : ai - bi;
}
