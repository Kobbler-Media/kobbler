import type { StaticRoute } from '#lib/shell/link.js';
import { isSort, type SortOption } from './sorts.js';

export interface Option {
	id: string;
	label: string;
	/** Only for people who manage the library. */
	manage?: boolean;
}

/** One more way to narrow a list: a choice from a few, or something typed or looked up. */
export type Extra = {
	label: string;
	/** Behind "More filters" rather than in the bar. */
	more?: boolean;
	/** The heading it stands under among the other filters; its own label when left out. */
	section?: string;
	/** The one filter chip this is any use with; "all" has a use for everything. */
	only?: string;
} & (
	| { options: readonly Option[] }
	| { kind: 'date' | 'number'; hint?: string }
	/** Ids with commas between. */
	| { kind: 'ids'; from: readonly Option[] }
	| {
			kind: 'ids';
			hint: string;
			single?: boolean;
			find: (by: { q: string } | { ids: string }) => Promise<Option[]>;
	  }
);

/** What a library list can be narrowed and ordered by. */
export interface ListSpec {
	path: StaticRoute;
	/** "movie", "movies" */
	noun: readonly [one: string, many: string];
	filters: readonly Option[];
	/** The filters are kinds of the same thing, drawn as one control. */
	segmented?: boolean;
	/** The first one is the default. */
	sorts: readonly SortOption[];
	/** The server can't break ties with a second order. */
	oneSort?: boolean;
	genres?: boolean;
	/** Left out when every genre goes with every filter chip. */
	genreFits?: (genre: string, filter: string) => boolean;
	/** False when the server can't look for a name in this list. */
	searchable?: boolean;
	/** More choices by URL name; the first option is the default. */
	extras?: Readonly<Record<string, Extra>>;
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

const TYPED = { date: /^\d{4}-\d\d-\d\d$/, number: /^\d+$/, ids: /^\d+(,\d+)*$/ };

export const unset = (x: Extra) => ('options' in x ? x.options[0].id : '');

export const usable = (x: Extra, filter: string, spec: ListSpec) =>
	!x.only || filter === spec.filters[0].id || filter === x.only;

function readExtra(v: string | null, x: Extra): string {
	if ('options' in x) return oneOf(v, x.options);
	return v && TYPED[x.kind].test(v) ? v : '';
}

/** The extras set to something, the ones the chosen kind has no use for left out. */
export const setExtras = (s: ListState, spec: ListSpec): [string, Extra][] =>
	Object.entries(spec.extras ?? {}).filter(
		([k, x]) => usable(x, s.filter, spec) && s.extras[k] !== unset(x)
	);

/** The genre asked for, unless nothing under this chip has it. */
const fitting = (genre: string, filter: string, spec: ListSpec) =>
	spec.genres && (spec.genreFits?.(genre, filter) ?? true) ? genre : '';

export function readState(p: URLSearchParams, spec: ListSpec): ListState {
	const sort = p.get('sort') ?? '';
	const filter = oneOf(p.get('filter'), spec.filters);
	return {
		filter,
		sort:
			isSort(sort, spec.sorts) && !(spec.oneSort && sort.includes(',')) ? sort : spec.sorts[0].id,
		genre: fitting(p.get('genre') ?? '', filter, spec),
		q: spec.searchable === false ? '' : (p.get('q')?.trim() ?? ''),
		extras: Object.fromEntries(
			Object.entries(spec.extras ?? {}).map(([k, x]) => [
				k,
				usable(x, filter, spec) ? readExtra(p.get(k), x) : unset(x)
			])
		)
	};
}

/** The URL query for a state, defaults left out so the plain view has a plain URL. */
export function urlQuery(s: ListState, spec: ListSpec): Record<string, string | undefined> {
	const unless = (v: string, fallback: string) => (v === fallback ? undefined : v || undefined);
	return {
		filter: unless(s.filter, spec.filters[0].id),
		sort: unless(s.sort, spec.sorts[0].id),
		genre: fitting(s.genre, s.filter, spec) || undefined,
		q: s.q || undefined,
		...Object.fromEntries(setExtras(s, spec).map(([k]) => [k, s.extras[k]]))
	};
}

/** How many choices differ from the default, the order and the filter chips not counted. */
export function narrowedBy(s: ListState, spec: ListSpec): number {
	return (s.genre ? 1 : 0) + (s.q ? 1 : 0) + setExtras(s, spec).length;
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
