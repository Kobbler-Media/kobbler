import type { UserNotification } from '#lib/api/types.js';

/** Where the next page starts. The server pages by offset over what it would list now, so with only
 *  unread ones listed, those read here since no longer count. */
export function nextOffset(items: UserNotification[], unreadOnly: boolean): number {
	return unreadOnly ? items.filter((n) => !n.read).length : items.length;
}

const newestFirst = (a: UserNotification, b: UserNotification) =>
	b.created_at.localeCompare(a.created_at);

/** Adds a page to the list: arrivals join the top, older ones the end, and repeats take the fresh copy. */
export function merge(have: UserNotification[], page: UserNotification[]): UserNotification[] {
	const byId = new Map([...have, ...page].map((n) => [n.id, n]));
	return [...byId.values()].sort(newestFirst);
}
