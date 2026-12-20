import type { IdentifyResult } from '#lib/api/identify.js';
import { normTitle } from './guess.js';

/** The result to offer in one click: the very same title, and a year that does not contradict the name's. */
export function confidentResult(
	results: IdentifyResult[],
	title: string,
	year: number | null
): IdentifyResult | null {
	const want = normTitle(title);
	const same = results.filter((r) => normTitle(r.title) === want);
	if (year == null) return same[0] ?? null;
	return (
		same.find((r) => r.year === year) ??
		same.find((r) => r.year != null && Math.abs(r.year - year) === 1) ??
		null
	);
}
