import type { ReleaseDates } from '#lib/api/types.js';

/** How long after its opening a film still counts as showing. */
const RUN_DAYS = 120;

/** Calendar days as `YYYY-MM-DD`, which compare as text. */
const day = (iso: string | null | undefined) => iso?.slice(0, 10) || null;

const localDay = (d: Date) =>
	[d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

function short(iso: string, now: Date): string {
	const [y, m, d] = iso.split('-').map(Number);
	return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'short',
		...(y !== now.getFullYear() && { year: 'numeric' })
	});
}

/** Where a film can be seen, in a few words: the best that is true already, or what comes next. */
export function releaseLine(
	dates: Partial<ReleaseDates> | null | undefined,
	released: string | null | undefined,
	now = new Date()
): string | null {
	const today = localDay(now);
	const cinema = [day(dates?.theatrical), day(dates?.theatrical_limited)]
		.filter((d) => d !== null)
		.sort()[0];
	const digital = day(dates?.digital);
	const disc = day(dates?.physical);
	const out = (d: string | null | undefined) => !!d && d <= today;

	if (out(digital)) return 'Digital';
	if (out(disc)) return 'On disc';
	if (out(cinema)) {
		const showing = new Date(now);
		showing.setDate(showing.getDate() - RUN_DAYS);
		const place = cinema! >= localDay(showing) ? 'In cinemas' : 'Released';
		return digital ? `${place} · Digital ${short(digital, now)}` : place;
	}
	const next = [
		{ name: 'In cinemas', on: cinema },
		{ name: 'Digital', on: digital },
		{ name: 'On disc', on: disc }
	]
		.filter((n) => n.on)
		.sort((a, b) => a.on!.localeCompare(b.on!))[0];
	if (next) return `${next.name} ${short(next.on!, now)}`;
	const any = day(released);
	if (!any) return null;
	return out(any) ? 'Released' : `Out ${short(any, now)}`;
}
