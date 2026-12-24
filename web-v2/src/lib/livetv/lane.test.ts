import { describe, expect, it } from 'vitest';
import { itemsOf } from './bundle.js';
import { programme } from './fixtures.js';
import { cardAt, cardsNear, placeCards } from './lane.js';

const MIN = 60_000;
const now = 100 * MIN;
const p = (from: number, to: number, image: string | null = null) =>
	programme({ title: `${from}`, start: from * MIN, end: to * MIN, image });
const cards = placeCards(
	itemsOf([p(0, 60), p(60, 160, 'a.jpg'), p(160, 190, 'b.jpg'), p(190, 191)]),
	now
);

describe('placeCards', () => {
	it('sizes cards by length within limits and sets them side by side', () => {
		expect(cards.map((c) => [c.left, c.width])).toEqual([
			[0, 156],
			[160, 270],
			[434, 128],
			[566, 128]
		]);
	});
	it('shows art on what is on now and on longer programmes only', () => {
		expect(cards.map((c) => c.art)).toEqual([false, true, false, false]);
	});
});

describe('cardAt', () => {
	it.each([
		['the programme on then', 100, 1],
		['the next one, from a gap or before the start', -5, 0],
		['the last one, after the listings end', 500, 3]
	])('%s', (_, t, want) => expect(cardAt(cards, t * MIN)).toBe(cards[want]));
	it('is nothing without listings', () => expect(cardAt([], 0)).toBeUndefined());
});

describe('cardsNear', () => {
	it('keeps only cards touching the stretch', () => {
		expect(cardsNear(cards, 200, 440)).toEqual([cards[1], cards[2]]);
	});
});
