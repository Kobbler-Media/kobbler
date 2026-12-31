import type { HomeRowInput, HomeRowSetting, SeeAll } from '#lib/api/discover.js';

export const toInput = (rows: HomeRowSetting[]): HomeRowInput[] =>
	rows.map(({ id, hidden, custom, title, list, params }) =>
		custom ? { id, hidden, title, list, params } : { id, hidden }
	);

/** Adds a row, or puts it in place of one already made. */
export function keepRow(
	rows: HomeRowSetting[],
	row: SeeAll & { title: string },
	replaces?: string
): HomeRowInput[] {
	const input = toInput(rows);
	return replaces ? input.map((r) => (r.id === replaces ? { ...r, ...row } : r)) : [row, ...input];
}

export const sameRows = (a: HomeRowSetting[], b: HomeRowSetting[]) =>
	JSON.stringify(toInput(a)) === JSON.stringify(toInput(b));
