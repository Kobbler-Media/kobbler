import type { GuideProgramme } from './guide.js';

const MIN = 60_000;
const SHORT = 15 * MIN;
const LONGEST = 60 * MIN;

/** Short enough to be part of a run. */
export const isShort = (p: { start: number; end: number }) => p.end - p.start <= SHORT;

/** One card in the guide: a programme, or a run of short ones. `start` and `end` are what is
 *  drawn, so they never overlap the next card; the shows keep the times the guide gave them. */
export interface GuideItem {
	start: number;
	end: number;
	shows: GuideProgramme[];
}

/** Feeds repeat entries and let them run into each other: the later start wins. */
export function tidy(programmes: GuideProgramme[]): GuideItem[] {
	const sorted = programmes
		.filter((p) => p.end > p.start)
		.sort((a, b) => a.start - b.start || b.end - a.end);
	const out: GuideItem[] = [];
	for (const p of sorted) {
		const last = out[out.length - 1];
		if (last?.start === p.start) {
			if (last.shows[0].title !== p.title) out[out.length - 1] = { ...p, shows: [p] };
			continue;
		}
		if (last && last.end > p.start) last.end = p.start;
		out.push({ start: p.start, end: p.end, shows: [p] });
	}
	return out;
}

function bundle(items: GuideItem[]): GuideItem[] {
	const out: GuideItem[] = [];
	let open: GuideItem | null = null;
	for (const item of items) {
		const short = isShort(item);
		if (open && short && item.start - open.end <= MIN && item.end - open.start <= LONGEST) {
			open.end = item.end;
			open.shows.push(...item.shows);
			continue;
		}
		out.push(item);
		open = short ? item : null;
	}
	return out;
}

const made = new WeakMap<GuideProgramme[], GuideItem[]>();

/** The cards for a channel's programmes, kept for as long as that list is. */
export function itemsOf(programmes: GuideProgramme[]): GuideItem[] {
	let items = made.get(programmes);
	if (!items) made.set(programmes, (items = bundle(tidy(programmes))));
	return items;
}

export const isBundle = (item: GuideItem) => item.shows.length > 1;

export function itemAt(items: GuideItem[], t: number): GuideItem | undefined {
	return items.find((i) => i.start <= t && i.end > t);
}

/** The show whose art stands for the card. */
export function faceOf(item: GuideItem): GuideProgramme {
	return item.shows.find((s) => s.image) ?? item.shows[0];
}

export function bundleTitle(shows: GuideProgramme[]): string {
	const titles = [...new Set(shows.map((s) => s.title))];
	if (titles.length < 3) return titles.join(' and ');
	return `${titles[0]}, ${titles[1]} and ${titles.length - 2} more`;
}
