import type { Book } from '#lib/api/types.js';
import { isActivelyWanted } from '#lib/media/status.js';

export const AUTHOR_MODES = [
	{ id: 'all', label: 'All books' },
	{ id: 'new_only', label: 'New books' },
	{ id: 'none', label: 'Nothing' }
] as const;

export const SERIES_MODES = [
	{ id: 'all', label: 'All books' },
	{ id: 'new_only', label: 'New books' },
	{ id: 'fill_gaps', label: 'Gaps only' },
	{ id: 'none', label: 'Nothing' },
	{ id: 'inherit', label: 'Same as author' }
] as const;

export const inLibrary = (b: Book) => b.is_in_library !== false;

/** Books known to the provider but not owned and not being chased: what "want all" would add. */
export const missing = (books: Book[]) =>
	books.filter(
		(b) => !inLibrary(b) && !isActivelyWanted(b.want_status) && b.want_status !== 'skipped'
	);

export const chasing = (books: Book[]) =>
	books.filter((b) => !inLibrary(b) && isActivelyWanted(b.want_status));
