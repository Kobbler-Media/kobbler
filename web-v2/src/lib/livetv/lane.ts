import { faceOf, type GuideItem } from './bundle.js';
import { airState } from './guide.js';

export interface LaneCard {
	item: GuideItem;
	left: number;
	width: number;
	art: boolean;
}

const GAP = 4;
const PX_PER_MIN = 2.6;
const ART_FROM_MIN = 45;

function sizeOf(item: GuideItem, now: number): { width: number; art: boolean } {
	const minutes = (item.end - item.start) / 60_000;
	const live = airState(item, now) === 'live';
	const art = !!faceOf(item).image && (live || minutes >= ART_FROM_MIN);
	const [min, max] = live ? [270, 300] : art ? [230, 270] : [128, 200];
	return { art, width: Math.round(Math.min(max, Math.max(min, minutes * PX_PER_MIN))) };
}

/** A channel's cards end to end. Widths come from here and not from layout, so a lane can be moved
 *  to a time without measuring it. */
export function placeCards(items: GuideItem[], now: number): LaneCard[] {
	let left = 0;
	return items.map((item) => {
		const card = { item, left, ...sizeOf(item, now) };
		left += card.width + GAP;
		return card;
	});
}

/** The card a lane rests on at a time: what is on then, else what comes next. */
export function cardAt(cards: LaneCard[], t: number): LaneCard | undefined {
	return cards.find((c) => c.item.end > t) ?? cards[cards.length - 1];
}

export function cardsNear(cards: LaneCard[], from: number, to: number): LaneCard[] {
	return cards.filter((c) => c.left + c.width > from && c.left < to);
}
