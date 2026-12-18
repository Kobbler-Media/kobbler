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

/** Series an author's books belong to, most books first. */
export function seriesOf(books: Book[]): { id: string; name: string; count: number }[] {
	const m = new Map<string, { id: string; name: string; count: number }>();
	for (const b of books) {
		const list = b.series_memberships?.length
			? b.series_memberships.map((s) => [s.series_id, s.series_name] as const)
			: b.series_id && b.series_name
				? [[b.series_id, b.series_name] as const]
				: [];
		for (const [id, name] of list) {
			const e = m.get(id) ?? { id, name, count: 0 };
			e.count++;
			m.set(id, e);
		}
	}
	return [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
