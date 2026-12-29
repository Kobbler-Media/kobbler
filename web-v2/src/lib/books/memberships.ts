import * as api from '#lib/api/index.js';
import type { Book, SeriesMembership } from '#lib/api/types.js';

/** Every series a book is in, its main one first. */
export function membershipsOf(
	b: Pick<Book, 'series_memberships' | 'series_id' | 'series_name' | 'series_index'>
): SeriesMembership[] {
	if (b.series_memberships?.length) return b.series_memberships;
	if (!b.series_id || !b.series_name) return [];
	return [
		{
			series_id: b.series_id,
			series_name: b.series_name,
			series_index: b.series_index,
			is_primary: true
		}
	];
}

export interface SeriesRow {
	/** Null until a series that doesn't exist yet is created on save. */
	id: string | null;
	name: string;
	index: string;
	primary: boolean;
}

/** Exactly one row is the main series. */
function withPrimary(rows: SeriesRow[]): SeriesRow[] {
	const at = Math.max(
		0,
		rows.findIndex((r) => r.primary)
	);
	return rows.map((r, i) => ({ ...r, primary: i === at }));
}

export const rowsOf = (ms: SeriesMembership[]): SeriesRow[] =>
	withPrimary(
		ms.map((m) => ({
			id: m.series_id,
			name: m.series_name,
			index: m.series_index == null ? '' : String(m.series_index),
			primary: m.is_primary
		}))
	);

export function addRow(rows: SeriesRow[], s: { id: string | null; name: string }): SeriesRow[] {
	const name = s.name.trim();
	const listed = rows.some((r) =>
		s.id && r.id ? r.id === s.id : r.name.toLowerCase() === name.toLowerCase()
	);
	if (!name || listed) return rows;
	return withPrimary([...rows, { id: s.id, name, index: '', primary: false }]);
}

export const removeRow = (rows: SeriesRow[], i: number) =>
	withPrimary(rows.filter((_, j) => j !== i));

export const setPrimary = (rows: SeriesRow[], i: number): SeriesRow[] =>
	rows.map((r, j) => ({ ...r, primary: i === j }));

interface Entry {
	series_id: string;
	series_index: number | null;
	is_primary: boolean;
}

interface Writes {
	createSeries: (s: { name: string }) => Promise<{ id: string }>;
	updateBook: (id: string, body: { series_memberships: Entry[] }) => Promise<unknown>;
}

function indexOf(r: SeriesRow): number | null {
	const t = r.index.trim();
	if (!t) return null;
	const n = Number(t);
	if (!Number.isFinite(n)) throw new Error(`The number in ${r.name} must be a number.`);
	return n;
}

export async function saveMemberships(
	bookId: string,
	before: SeriesMembership[],
	rows: SeriesRow[],
	{ createSeries, updateBook }: Writes = api
): Promise<void> {
	if (JSON.stringify(rows) === JSON.stringify(rowsOf(before))) return;
	const numbered = rows.map((r) => ({ ...r, number: indexOf(r) }));
	const entries = new Map<string, Entry>();
	for (const r of numbered) {
		const id = r.id ?? (await createSeries({ name: r.name })).id;
		const had = entries.get(id);
		entries.set(id, {
			series_id: id,
			series_index: had?.series_index ?? r.number,
			is_primary: r.primary || !!had?.is_primary
		});
	}
	await updateBook(bookId, { series_memberships: [...entries.values()] });
}
