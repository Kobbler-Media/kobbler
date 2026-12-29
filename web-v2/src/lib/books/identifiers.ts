export type EntityKind = 'book' | 'author' | 'series';

const LABELS: Record<string, string> = {
	hardcover: 'Hardcover',
	hardcover_slug: 'Hardcover page name',
	openlibrary: 'Open Library',
	googlebooks: 'Google Books',
	google: 'Google Books',
	goodreads: 'Goodreads',
	asin: 'Amazon ASIN',
	audnexus: 'Audible',
	audible: 'Audible',
	librarything: 'LibraryThing',
	isbn: 'ISBN',
	isbn13: 'ISBN-13',
	isbn10: 'ISBN-10'
};

/** The keys worth suggesting when adding one by hand. */
export const KNOWN_KEYS = [
	'isbn13',
	'isbn10',
	'hardcover',
	'hardcover_slug',
	'openlibrary',
	'googlebooks',
	'goodreads',
	'asin',
	'librarything'
];

export const ISBN = /^(97[89])?\d{9}[\dX]$/i;
const isIsbn = (key: string) => key.startsWith('isbn');

export const identifierLabel = (key: string) =>
	LABELS[key] ?? key.charAt(0).toUpperCase() + key.slice(1).replaceAll('_', ' ');

const HARDCOVER = { book: 'books', author: 'authors', series: 'series' };
const GOODREADS = { book: 'book/show', author: 'author/show', series: 'series' };

function openLibrary(id: string, kind: EntityKind): string {
	const key = id.split('/').filter(Boolean).at(-1) ?? id;
	const section = kind === 'author' ? 'authors' : key.endsWith('M') ? 'books' : 'works';
	return `https://openlibrary.org/${section}/${encodeURIComponent(key)}`;
}

type Site = [key: string, label: string, href: (id: string, kind: EntityKind) => string];

const isbnPage = (id: string) =>
	`https://openlibrary.org/isbn/${encodeURIComponent(id.replace(/[-\s]/g, ''))}`;
const amazon = (id: string) => `https://www.amazon.com/dp/${encodeURIComponent(id)}`;
const audible = (id: string) => `https://www.audible.com/pd/${encodeURIComponent(id)}`;
const google = (id: string) => `https://books.google.com/books?id=${encodeURIComponent(id)}`;

// Hardcover's pages go by name; its numeric id opens nothing. The first key a label has wins.
const SITES: Site[] = [
	[
		'hardcover_slug',
		'Hardcover',
		(id, kind) => `https://hardcover.app/${HARDCOVER[kind]}/${encodeURIComponent(id)}`
	],
	[
		'goodreads',
		'Goodreads',
		(id, kind) => `https://www.goodreads.com/${GOODREADS[kind]}/${encodeURIComponent(id)}`
	],
	['openlibrary', 'Open Library', openLibrary],
	['isbn13', 'Open Library', isbnPage],
	['isbn10', 'Open Library', isbnPage],
	['isbn', 'Open Library', isbnPage],
	['googlebooks', 'Google Books', google],
	['google', 'Google Books', google],
	['audnexus', 'Audible', audible],
	['audible', 'Audible', audible],
	['asin', 'Amazon', amazon],
	[
		'librarything',
		'LibraryThing',
		(id) => `https://www.librarything.com/work/${encodeURIComponent(id)}`
	]
];

/** The pages other sites have for this title, one link per site. */
export function providerLinks(
	ids: Record<string, string> | null | undefined,
	kind: EntityKind
): { label: string; href: string }[] {
	const out = new Map<string, string>();
	for (const [key, label, href] of SITES) {
		const id = String(ids?.[key] ?? '').trim();
		if (id && !out.has(label)) out.set(label, href(id, kind));
	}
	return [...out].map(([label, href]) => ({ label, href }));
}

export interface IdentifierRow {
	key: string;
	value: string;
	/** Stored already, so its key is fixed. */
	saved?: boolean;
}

export const identifierRows = (ids: Record<string, string> | null | undefined): IdentifierRow[] =>
	Object.entries(ids ?? {}).map(([key, value]) => ({ key, value: String(value), saved: true }));

/** The identifiers to send: only what changed, with null for one that is gone.
 *  Throws the reason when a row can't be saved. */
export function identifierPatch(
	current: Record<string, string>,
	rows: IdentifierRow[]
): Record<string, string | null> {
	const out: Record<string, string | null> = {};
	const seen = new Set<string>();
	for (const row of rows) {
		const key = row.key.trim().toLowerCase().replace(/\s+/g, '_');
		let value = row.value.trim();
		if (!key && !value) continue;
		if (!key) throw new Error(`Say which site or number "${value}" is.`);
		const label = identifierLabel(key);
		if (seen.has(key)) throw new Error(`${label} is listed twice.`);
		seen.add(key);
		if (value === (current[key] ?? '')) continue;
		if (!value) {
			out[key] = null;
			continue;
		}
		if (isIsbn(key)) {
			value = value.replace(/[-\s]/g, '').toUpperCase();
			if (!ISBN.test(value)) throw new Error(`${row.value.trim()} is not a valid ISBN.`);
		}
		if (value !== current[key]) out[key] = value;
	}
	for (const key of Object.keys(current)) if (!seen.has(key)) out[key] = null;
	return out;
}
