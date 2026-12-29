import type { PaginatedResponse } from '#lib/api/types.js';

/** The part of a server list held in the browser: one unbroken run that grows at both ends. */
export interface Slice<T> {
	items: T[];
	next: string | null;
	prev: string | null;
	/** Position of the first item in the whole list, for lining up columns (see window.ts). */
	base: number;
}

export type ListResponse<T> = PaginatedResponse<T>;

export const EMPTY: Slice<never> = { items: [], next: null, prev: null, base: 0 };

export function fromStart<T>(page: ListResponse<T>): Slice<T> {
	return { items: page.items, next: page.next_cursor, prev: null, base: 0 };
}

/** A page around one title. */
export function fromAround<T>(page: ListResponse<T>): Slice<T> {
	return {
		items: page.items,
		next: page.next_cursor,
		prev: page.prev_cursor ?? null,
		base: page.offset ?? 0
	};
}

function unseen<T extends { id: string }>(have: T[], more: T[]): T[] {
	const seen = new Set(have.map((x) => x.id));
	return more.filter((x) => !seen.has(x.id));
}

export function append<T extends { id: string }>(s: Slice<T>, page: ListResponse<T>): Slice<T> {
	const fresh = unseen(s.items, page.items);
	return {
		...s,
		items: [...s.items, ...fresh],
		// A page of nothing new would be asked for again and again.
		next: page.items.length ? page.next_cursor : null
	};
}

/** At the real start of the list the first item goes back to the first column. */
export function prepend<T extends { id: string }>(s: Slice<T>, page: ListResponse<T>): Slice<T> {
	const fresh = unseen(s.items, page.items);
	const prev = page.items.length ? (page.prev_cursor ?? null) : null;
	return {
		...s,
		items: [...fresh, ...s.items],
		prev,
		base: prev ? s.base - fresh.length : 0
	};
}

export function without<T extends { id: string }>(s: Slice<T>, ids: ReadonlySet<string>): Slice<T> {
	return { ...s, items: s.items.filter((x) => !ids.has(x.id)) };
}
