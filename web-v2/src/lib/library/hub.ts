import type { LibraryStats } from '#lib/api/types.js';
import { link } from '#lib/shell/link.js';

export type HubKey = 'movies' | 'tv' | 'books' | 'audiobooks' | 'sports' | 'shelves' | 'people';

export interface HubTile {
	key: HubKey;
	label: string;
	href: string;
	count: string;
	image?: string | null;
	/** Covers and portraits are tall; they sit as a centred strip instead of filling the tile. */
	portrait: boolean;
}

const plural = (n: number, one: string, many = one + 's') =>
	`${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

export function hubTiles(
	s: LibraryStats,
	art: Partial<Record<HubKey, string | null>> = {}
): HubTile[] {
	const t = (
		key: HubKey,
		label: string,
		href: string,
		count: string,
		portrait = false
	): HubTile => ({ key, label, href, count, image: art[key], portrait });
	return [
		t('movies', 'Movies', link('/movies'), plural(s.movies_count, 'movie')),
		t('tv', 'TV shows', link('/tv'), plural(s.tv_shows_count, 'show')),
		t('books', 'Books', link('/books'), plural(s.books_count, 'book'), true),
		t(
			'audiobooks',
			'Audiobooks',
			link('/audiobooks'),
			plural(s.audiobooks_count, 'audiobook'),
			true
		),
		t('sports', 'Sports', link('/sports'), plural(s.sports_count, 'league')),
		t('shelves', 'Shelves & lists', link('/shelves'), plural(s.shelves_count, 'shelf', 'shelves')),
		t('people', 'People', link('/people'), plural(s.people_count, 'person', 'people'), true)
	];
}
