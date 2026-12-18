import type { ReadingData, ReadingStatus } from '#lib/api/types.js';

export const READING_STATUSES: { id: Exclude<ReadingStatus, null>; label: string }[] = [
	{ id: 'want_to_read', label: 'Want to read' },
	{ id: 'reading', label: 'Reading' },
	{ id: 'finished', label: 'Finished' }
];

export function readingLabel(status: ReadingStatus | undefined): string {
	return READING_STATUSES.find((s) => s.id === status)?.label ?? 'Not started';
}

/** The primary action's label: progress from any device counts. */
export function readLabel(
	r: Pick<ReadingData, 'status' | 'progress_percent'> | null | undefined
): string {
	const pct = Math.round(r?.progress_percent ?? 0);
	if (r?.status === 'finished') return 'Read again';
	if (pct >= 1 && pct < 100) return `Continue · ${pct}%`;
	return 'Read';
}

/** The API stores 1–5; 0 clears it (null is "leave alone" on the wire). */
export function ratingPayload(stars: number | null): number {
	return stars == null ? 0 : Math.min(5, Math.max(1, Math.round(stars)));
}

/** A whole number in range from a form field, or null when it isn't one. */
export function parseWhole(v: string | number, min: number, max: number): number | null {
	const n = typeof v === 'number' ? v : Number(String(v).trim());
	if (String(v).trim() === '' || !Number.isInteger(n) || n < min || n > max) return null;
	return n;
}

export function formatMinutes(min: number | null | undefined): string {
	if (!min) return '';
	const h = Math.floor(min / 60);
	return h ? `${h}h ${min % 60}m read` : `${min}m read`;
}
