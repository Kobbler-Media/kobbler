export interface Bookmark {
	cfi: string;
	/** Chapter label at the time it was made. */
	label: string;
	percent: number;
	created: string;
}

// The server's bookmark table is audiobook-only (position_seconds), so ebook
// bookmarks live in this browser, keyed by book.
const KEY = 'kobbler-reader-bookmarks-';

export function loadBookmarks(bookId: string, store: Pick<Storage, 'getItem'>): Bookmark[] {
	try {
		const raw = JSON.parse(store.getItem(KEY + bookId) ?? '[]');
		return Array.isArray(raw) ? raw.filter((b) => typeof b?.cfi === 'string') : [];
	} catch {
		return [];
	}
}

export function saveBookmarks(
	bookId: string,
	list: Bookmark[],
	store: Pick<Storage, 'setItem' | 'removeItem'>
): void {
	try {
		if (list.length) store.setItem(KEY + bookId, JSON.stringify(list));
		else store.removeItem(KEY + bookId);
	} catch {
		// Storage unavailable: bookmarks last for this visit only.
	}
}

/** Adds a mark at a location, or removes the one already there. Kept in book order. */
export function toggleBookmark(list: Bookmark[], mark: Bookmark): Bookmark[] {
	if (list.some((b) => b.cfi === mark.cfi)) return list.filter((b) => b.cfi !== mark.cfi);
	return [...list, mark].sort((a, b) => a.percent - b.percent);
}
