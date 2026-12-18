export function text(s: string | null | undefined): string | undefined {
	const t = s?.trim();
	return t ? t : undefined;
}

export function int(s: string | number | null | undefined): number | undefined {
	if (s === null || s === undefined || s === '') return undefined;
	const n = Number(s);
	return Number.isInteger(n) ? n : undefined;
}

export function list(s: string | null | undefined): string[] {
	return (s ?? '')
		.split(',')
		.map((x) => x.trim())
		.filter(Boolean);
}

/** Alternate titles go whole, so an emptied list clears them. */
export const titlesList = (ts: string[]) => ts.map((t) => t.trim()).filter(Boolean);

/** YYYY-MM-DD or nothing; the API's date fields reject anything else. */
export function day(s: string | null | undefined): string | undefined {
	const t = s?.trim().slice(0, 10);
	return t && /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : undefined;
}

/** Keys that may hold undefined become optional; the rest stay required. */
export type Dropped<T> = { [K in keyof T as undefined extends T[K] ? never : K]: T[K] } & {
	[K in keyof T as undefined extends T[K] ? K : never]?: Exclude<T[K], undefined>;
};

export function drop<T extends Record<string, unknown>>(o: T): Dropped<T> {
	return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Dropped<T>;
}
