import type { StaticRoute } from '#lib/shell/link.js';
import { isSort, type SortOption } from './sorts.js';

export interface Option {
	id: string;
	label: string;
	/** Only for people who manage the library. */
	manage?: boolean;
}

/** What a library list can be narrowed and ordered by. */
export interface ListSpec {
	path: StaticRoute;
	/** "movie", "movies" */
	noun: readonly [one: string, many: string];
	filters: readonly Option[];
	/** The first one is the default. */
	sorts: readonly SortOption[];
	/** The server can't break ties with a second order. */
	oneSort?: boolean;
	genres?: boolean;
	/** False when the server can't look for a name in this list. */
	searchable?: boolean;
	/** More choices by URL name; the first option is the default. */
	extras?: Readonly<Record<string, { label: string; options: readonly Option[] }>>;
}

export interface ListState {
	filter: string;
	sort: string;
	genre: string;
	q: string;
	extras: Record<string, string>;
}

const oneOf = (v: string | null, list: readonly Option[]) =>
	list.find((x) => x.id === v)?.id ?? list[0].id;

export function readState(p: URLSearchParams, spec: ListSpec): ListState {
	const sort = p.get('sort') ?? '';
	return {
		filter: oneOf(p.get('filter'), spec.filters),
		sort:
			isSort(sort, spec.sorts) && !(spec.oneSort && sort.includes(',')) ? sort : spec.sorts[0].id,
		genre: spec.genres ? (p.get('genre') ?? '') : '',
		q: spec.searchable === false ? '' : (p.get('q')?.trim() ?? ''),
		extras: Object.fromEntries(
			Object.entries(spec.extras ?? {}).map(([k, x]) => [k, oneOf(p.get(k), x.options)])
		)
	};
}

/** The URL query for a state, defaults left out so the plain view has a plain URL. */
export function urlQuery(s: ListState, spec: ListSpec): Record<string, string | undefined> {
	const unless = (v: string, fallback: string) => (v === fallback ? undefined : v || undefined);
	return {
		filter: unless(s.filter, spec.filters[0].id),
		sort: unless(s.sort, spec.sorts[0].id),
		genre: s.genre || undefined,
		q: s.q || undefined,
		...Object.fromEntries(
			Object.entries(spec.extras ?? {}).map(([k, x]) => [k, unless(s.extras[k], x.options[0].id)])
		)
	};
}

/** How many choices differ from the default, the order and the filter chips not counted. */
export function narrowedBy(s: ListState, spec: ListSpec): number {
	return (
		(s.genre ? 1 : 0) +
		(s.q ? 1 : 0) +
		Object.entries(spec.extras ?? {}).filter(([k, x]) => s.extras[k] !== x.options[0].id).length
	);
}

export function isFiltered(s: ListState, spec: ListSpec): boolean {
	return s.filter !== spec.filters[0].id || narrowedBy(s, spec) > 0;
}

export function isDefault(s: ListState, spec: ListSpec): boolean {
	return !isFiltered(s, spec) && s.sort === spec.sorts[0].id;
}

/** Names one list view, for what is remembered about it. */
export function viewKey(s: ListState, spec: ListSpec): string {
	const q = Object.entries(urlQuery(s, spec)).filter(([, v]) => v);
	return spec.path + '?' + new URLSearchParams(q as [string, string][]).toString();
}
