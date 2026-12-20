import {
	getAvailableLetters,
	getBookGenres,
	getBooks,
	getFirstBookByLetter
} from '#lib/api/index.js';
import type { Book } from '#lib/api/types.js';
import { letterOf } from '@koblibs/ui';
import type { PageRequest } from '#lib/library/list/endless.svelte.js';
import type { ListSpec, ListState } from '#lib/library/list/query.js';
import type { Genre, Section } from '#lib/library/list/section.js';
import { STORAGE_SORTS, type SortOption } from '#lib/library/list/sorts.js';
import { sortMeta } from '#lib/library/list/usage.js';
import { formatRuntime, joinMeta } from '#lib/media/format.js';
import type { Tile } from '#lib/media/tile.js';
import { route } from '#lib/shell/link.js';
import { authorNames, bookTile } from './tiles.js';

const filters = [
	{ id: 'all', label: 'All' },
	{ id: 'library', label: 'In library' },
	{ id: 'wanted', label: 'Wanted' }
];
const orphaned = { id: 'orphaned', label: 'Outside media folders', manage: true };

const sortsFor = (recent: string, oldest: string): SortOption[] => [
	{ id: 'title', label: 'A to Z' },
	{ id: 'created_at', label: 'Recently added' },
	...STORAGE_SORTS.map((s) =>
		s.id === 'watched_desc'
			? { ...s, label: recent }
			: s.id === 'watched_asc'
				? { ...s, label: oldest }
				: s
	)
];

const bookSpec: ListSpec = {
	path: '/books',
	noun: ['book', 'books'],
	filters,
	sorts: sortsFor('Recently read', 'Least recently read'),
	genres: true,
	extras: {
		where: {
			label: 'Where',
			options: [
				{ id: 'any', label: 'Anywhere' },
				{ id: 'synced', label: 'On an e-reader' },
				{ id: 'pending', label: 'Waiting to sync' },
				orphaned
			]
		}
	}
};

const audiobookSpec: ListSpec = {
	path: '/audiobooks',
	noun: ['audiobook', 'audiobooks'],
	filters,
	sorts: sortsFor('Recently played', 'Least recently played'),
	genres: true,
	extras: { where: { label: 'Where', options: [{ id: 'any', label: 'Anywhere' }, orphaned] } }
};

export type BookFormat = 'ebook' | 'audiobook';

export function bookFilters(s: ListState, format: BookFormat) {
	const { where } = s.extras;
	// Being on an e-reader or outside the media folders only happens to books that are here.
	const owned = where !== 'any' || s.filter === 'library';
	return {
		format,
		genre: s.genre || undefined,
		filter: where === 'synced' || where === 'pending' ? where : undefined,
		in_library: owned ? true : undefined,
		orphaned: where === 'orphaned' ? true : undefined,
		// Both groups leave out books merely known from a series or author; 'library_visible' adds owned ones.
		want_status: s.filter === 'wanted' ? 'active' : owned ? undefined : 'library_visible'
	};
}

export function bookParams(s: ListState, format: BookFormat, page: PageRequest) {
	const { cursor, offset, direction, ...rest } = page;
	const filtered = bookFilters(s, format);
	// A search is ranked by relevance and paged by position.
	if (s.q) return { ...filtered, ...rest, search: s.q, search_offset: cursor ? offset : undefined };
	return { ...filtered, ...rest, sort: s.sort, cursor, direction };
}

/** A wanted audiobook has nothing to play yet, so it opens as a book. */
export function audiobookTile(b: Book, sort: string, now = new Date()): Tile {
	const tile = bookTile(b);
	return {
		...tile,
		href: b.is_in_library === false ? tile.href : route('/audiobooks/[id]', { id: b.id }),
		meta:
			sortMeta(b, sort, 'Played', now) ??
			joinMeta(
				authorNames(b),
				b.duration_seconds && formatRuntime(Math.round(b.duration_seconds / 60))
			)
	};
}

function section(
	spec: ListSpec,
	format: BookFormat,
	tile: (b: Book, sort: string) => Tile
): Section<Book> {
	const letterFilters = (s: ListState) => {
		const { orphaned: _, ...rest } = bookFilters(s, format);
		return rest;
	};
	async function genres(s: ListState): Promise<Genre[]> {
		const { in_library, want_status } = bookFilters(s, format);
		const countable = s.extras.where === 'any' && !s.q;
		return (await getBookGenres({ format, in_library, want_status })).map((g) => ({
			name: g.name,
			count: countable ? g.book_count : undefined
		}));
	}
	return {
		spec,
		fetch: (s, page) => getBooks(bookParams(s, format, page)),
		tile: (b, s) => tile(b, s.sort),
		// The letters know nothing of media folders.
		seeks: (s) =>
			(s.sort === 'title' || s.sort === 'created_at') && !s.q && s.extras.where !== 'orphaned',
		letters: {
			available: (s) => getAvailableLetters(letterFilters(s)),
			first: (s, letter) => getFirstBookByLetter(letter, letterFilters(s)),
			of: (b) => letterOf(b.title)
		},
		genres,
		covers: format === 'audiobook'
	};
}

export const books = section(bookSpec, 'ebook', (b, sort) => {
	const tile = bookTile(b);
	return { ...tile, meta: sortMeta(b, sort, 'Read') ?? tile.meta };
});
export const audiobooks = section(audiobookSpec, 'audiobook', audiobookTile);
