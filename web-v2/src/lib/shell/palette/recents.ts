import type { ResultItem } from './results.js';

/** What this person last opened from search, kept in the browser per profile. */
const KEEP = 6;
const storageKey = (userId: string) => `kobbler-recent-search:${userId}`;

export function parseRecents(raw: string | null): ResultItem[] {
	try {
		const v: unknown = JSON.parse(raw ?? '[]');
		return Array.isArray(v)
			? v.filter(
					(i): i is ResultItem => !!i && typeof i.href === 'string' && typeof i.title === 'string'
				)
			: [];
	} catch {
		return [];
	}
}

export function addRecent(list: ResultItem[], item: ResultItem): ResultItem[] {
	// Whether it's in the library changes, so that isn't remembered.
	const rest = { ...item };
	delete rest.status;
	delete rest.want;
	return [rest, ...list.filter((i) => i.href !== item.href)].slice(0, KEEP);
}

export function loadRecents(userId: string): ResultItem[] {
	return parseRecents(localStorage.getItem(storageKey(userId)));
}

export function remember(userId: string, item: ResultItem) {
	try {
		localStorage.setItem(storageKey(userId), JSON.stringify(addRecent(loadRecents(userId), item)));
	} catch {
		// Private windows can refuse storage; recents are only a convenience.
	}
}

export function forgetRecents(userId: string) {
	localStorage.removeItem(storageKey(userId));
}
