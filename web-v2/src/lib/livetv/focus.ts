import { itemAt, type GuideItem } from './bundle.js';
import type { Window } from './guide.js';

/** Where the guide is pointing: a card in Favs, or a channel at a moment. Holding the moment and
 *  not the programme keeps the column while moving down, and survives the listings reloading. */
export type Spot = { fav: number } | { row: number; at: number };

export interface Sheet {
	rows: number;
	favs: number;
	items: (row: number) => GuideItem[];
	now: number;
	/** The times the guide can reach. */
	span: Window;
}

const PAGE = 5;
const clamp = (n: number, max: number) => Math.min(max, Math.max(0, n));

function sideways(row: number, at: number, step: 1 | -1, s: Sheet): Spot {
	const items = s.items(row);
	const here = itemAt(items, at);
	const to =
		step > 0
			? items.find((i) => i.start >= (here?.end ?? at) && i.start < s.span.to)
			: items.findLast((i) => i.end <= (here?.start ?? at) && i.end > s.span.from);
	if (!to) return { row, at };
	const live = to.start <= s.now && to.end > s.now;
	return { row, at: live ? s.now : Math.max(to.start, s.span.from) };
}

/** Where a key leads, or null when the key means nothing here. */
export function moveSpot(spot: Spot, key: string, s: Sheet): Spot | null {
	if ('fav' in spot) {
		if (key === 'ArrowRight') return { fav: clamp(spot.fav + 1, s.favs - 1) };
		if (key === 'ArrowLeft') return { fav: clamp(spot.fav - 1, s.favs - 1) };
		if (key === 'ArrowDown') return { row: 0, at: s.now };
		return key === 'ArrowUp' ? spot : null;
	}
	const { row, at } = spot;
	const down = (n: number): Spot => ({ row: clamp(row + n, s.rows - 1), at });
	switch (key) {
		case 'ArrowRight':
			return sideways(row, at, 1, s);
		case 'ArrowLeft':
			return sideways(row, at, -1, s);
		case 'ArrowDown':
			return down(1);
		case 'ArrowUp':
			return row === 0 && s.favs ? { fav: 0 } : down(-1);
		case 'PageDown':
			return down(PAGE);
		case 'PageUp':
			return down(-PAGE);
		case 'Home':
			return { row, at: s.now };
		default:
			return null;
	}
}
