/** Keys the list endpoints take, from ListSort in crates/db/src/repositories/list_sort.rs. They
 *  stack: `watched_asc,size_desc` is least recently watched, biggest first within that. */
export interface SortOption {
	id: string;
	label: string;
	/** Only for people who manage the library. */
	manage?: boolean;
}

export const STORAGE_SORTS: readonly SortOption[] = [
	{ id: 'size_desc', label: 'Largest', manage: true },
	{ id: 'size_asc', label: 'Smallest', manage: true },
	{ id: 'watched_desc', label: 'Recently watched' },
	{ id: 'watched_asc', label: 'Least recently watched' },
	{ id: 'file_date_desc', label: 'Newest files', manage: true },
	{ id: 'file_date_asc', label: 'Oldest files', manage: true }
];

/** What films and shows can also be ordered by. */
export const SCREEN_SORTS: readonly SortOption[] = [
	{ id: 'year_desc', label: 'Newest release' },
	{ id: 'year_asc', label: 'Oldest release' },
	{ id: 'rating_desc', label: 'Highest rated' },
	{ id: 'rating_asc', label: 'Lowest rated' },
	...STORAGE_SORTS
];

const columnOf = (id: string) => id.replace(/_(asc|desc)$/, '');
/** Titles hardly ever tie, so an order under one would change nothing. */
const settles = (id: string) => id === 'title';

/** Whether `sort` is made of `options`, each on its own column, with nothing under a title. */
export function isSort(sort: string, options: readonly SortOption[]): boolean {
	const keys = sort.split(',');
	return (
		keys.every((k) => options.some((o) => o.id === k)) &&
		new Set(keys.map(columnOf)).size === keys.length &&
		!keys.slice(0, -1).some(settles)
	);
}

/** What can break ties under `sort`: any order on a column it doesn't use yet. */
export function thenBy(sort: string, options: readonly SortOption[]): SortOption[] {
	const keys = sort.split(',');
	if (keys.some(settles)) return [];
	const used = new Set(keys.map(columnOf));
	return options.filter((o) => !used.has(columnOf(o.id)));
}

/** "Largest" as a second order: "then largest". */
export function thenLabel(o: SortOption): string {
	return 'then ' + o.label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
}

/** Changes one level of the stack. An empty id cuts it there; levels below that still fit are kept. */
export function withSortAt(sort: string, level: number, id: string): string {
	const keys = sort.split(',');
	const above = keys.slice(0, level);
	if (!id) return above.join(',');
	if (settles(id)) return [...above, id].join(',');
	const used = new Set([...above, id].map(columnOf));
	const below = keys.slice(level + 1).filter((k) => !used.has(columnOf(k)));
	return [...above, id, ...below].join(',');
}
