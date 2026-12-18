/** The /books list state, kept in the URL so filters survive reloads and back. */
export const STATUSES = [
	{ id: 'all', label: 'All' },
	{ id: 'library', label: 'In library' },
	{ id: 'wanted', label: 'Wanted' },
	{ id: 'synced', label: 'Synced' },
	{ id: 'pending', label: 'Waiting to sync' },
	{ id: 'orphaned', label: 'Outside media roots', manage: true }
] as const;

export const SORTS = [
	{ id: 'recent', label: 'Recently added' },
	{ id: 'title', label: 'Title' },
	{ id: 'size', label: 'Largest' },
	{ id: 'file_date', label: 'Newest file' }
] as const;

export const FORMATS = [
	{ id: 'ebook', label: 'Ebooks' },
	{ id: 'audiobook', label: 'Audiobooks' },
	{ id: 'any', label: 'All formats' }
] as const;

export type Status = (typeof STATUSES)[number]['id'];
export type Sort = (typeof SORTS)[number]['id'];
export type Format = (typeof FORMATS)[number]['id'];

export interface BookQuery {
	q: string;
	status: Status;
	sort: Sort;
	format: Format;
	shelf: string;
}

export const PAGE_SIZE = 60;

export const DEFAULTS: BookQuery = {
	q: '',
	status: 'all',
	sort: 'recent',
	format: 'ebook',
	shelf: ''
};

const pickOne = <T extends string>(v: string | null, list: readonly { id: T }[], fallback: T): T =>
	(list.find((x) => x.id === v)?.id ?? fallback) as T;

export function parseQuery(sp: URLSearchParams): BookQuery {
	return {
		q: sp.get('q')?.trim() ?? '',
		status: pickOne(sp.get('status'), STATUSES, DEFAULTS.status),
		sort: pickOne(sp.get('sort'), SORTS, DEFAULTS.sort),
		format: pickOne(sp.get('format'), FORMATS, DEFAULTS.format),
		shelf: sp.get('shelf') ?? ''
	};
}

/** URL query for a state, defaults left out so the plain URL stays plain. */
export function toUrlQuery(q: BookQuery): Record<string, string | undefined> {
	const out: Record<string, string | undefined> = {};
	for (const k of Object.keys(DEFAULTS) as (keyof BookQuery)[])
		if (q[k] !== DEFAULTS[k]) out[k] = q[k];
	return out;
}

export interface Page {
	cursor?: string;
	offset?: number;
	/** Start the page at this book (a letter jump). */
	around?: string;
}

/** getBooks() options. A search ranks by relevance and pages by offset; the
 *  rest page by cursor in the chosen order. */
export function apiParams(q: BookQuery, page: Page, limit: number) {
	const p: Record<string, string | number | boolean | undefined> = { limit };
	if (q.status === 'library') p.in_library = true;
	else if (q.status === 'wanted') p.want_status = 'wanted';
	else if (q.status === 'orphaned') Object.assign(p, { in_library: true, orphaned: true });
	else if (q.status === 'synced' || q.status === 'pending')
		Object.assign(p, { in_library: true, filter: q.status });
	// 'all' is what v1 shows: owned plus explicitly wanted, not the pipeline states.
	else p.want_status = 'library_visible';
	if (q.format !== 'any') p.format = q.format;
	if (q.q) {
		p.search = q.q;
		if (page.offset) p.search_offset = page.offset;
	} else {
		p.sort = q.sort === 'recent' ? 'created_at' : q.sort === 'title' ? 'title' : `${q.sort}_desc`;
		if (page.cursor) p.cursor = page.cursor;
		if (page.around) Object.assign(p, { around: page.around, around_before: 0 });
	}
	return p;
}

/** getFirstBookByLetter() options for this list, or null when a letter jump can't land in it:
 *  the lookup is title-ordered and only knows owned books. */
export function letterLookup(
	q: BookQuery
): { inLibrary: true; filter: string; format?: string } | null {
	if (q.q || q.shelf || q.sort !== 'title' || q.status === 'wanted' || q.status === 'orphaned')
		return null;
	return {
		inLibrary: true,
		filter: q.status === 'synced' || q.status === 'pending' ? q.status : 'all',
		format: q.format === 'any' ? undefined : q.format
	};
}
