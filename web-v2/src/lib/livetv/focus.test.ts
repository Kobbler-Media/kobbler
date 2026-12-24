import { describe, expect, it } from 'vitest';
import { itemsOf } from './bundle.js';
import { programme } from './fixtures.js';
import { moveSpot, type Sheet, type Spot } from './focus.js';

const H = 3_600_000;
const p = (from: number, to: number) =>
	programme({ title: `${from}`, start: from * H, end: to * H });
const rows = [
	itemsOf([p(8, 9.5), p(9.5, 11), p(11, 12)]),
	itemsOf([p(9, 10), p(13, 14)]),
	[],
	itemsOf([p(6, 15)])
];
const sheet = (favs = 2): Sheet => ({
	rows: rows.length,
	favs,
	items: (r) => rows[r],
	now: 10 * H,
	span: { from: 0, to: 24 * H }
});
const on = (row: number, h: number): Spot => ({ row, at: h * H });

describe('moveSpot', () => {
	it.each([
		['right to the next programme', on(0, 10), 'ArrowRight', on(0, 11)],
		['right across a gap', on(1, 9), 'ArrowRight', on(1, 13)],
		['right from inside a gap', on(1, 11), 'ArrowRight', on(1, 13)],
		['not past the last programme', on(0, 11), 'ArrowRight', on(0, 11)],
		['left to an earlier programme', on(0, 10), 'ArrowLeft', on(0, 8)],
		['left onto what is on now, at now', on(0, 11), 'ArrowLeft', on(0, 10)],
		['left from inside a gap', on(1, 11), 'ArrowLeft', on(1, 9)],
		['not before the first programme', on(0, 8), 'ArrowLeft', on(0, 8)],
		['down at the same time', on(0, 11), 'ArrowDown', on(1, 11)],
		['down onto a channel with no listings', on(1, 11), 'ArrowDown', on(2, 11)],
		['nowhere sideways without listings', on(2, 11), 'ArrowRight', on(2, 11)],
		['not past the last channel', on(3, 11), 'ArrowDown', on(3, 11)],
		['a page at a time', on(0, 10), 'PageDown', on(3, 10)],
		['up from the first channel to Favs', on(0, 10), 'ArrowUp', { fav: 0 }],
		['along Favs', { fav: 0 }, 'ArrowRight', { fav: 1 }],
		['not past the last of Favs', { fav: 1 }, 'ArrowRight', { fav: 1 }],
		['down from Favs to now', { fav: 1 }, 'ArrowDown', on(0, 10)],
		['nowhere above Favs', { fav: 0 }, 'ArrowUp', { fav: 0 }],
		['home to now', on(3, 20), 'Home', on(3, 10)]
	] as [string, Spot, string, Spot][])('%s', (_, from, key, want) => {
		expect(moveSpot(from, key, sheet())).toEqual(want);
	});

	it('stays on the first channel when there are no Favs', () => {
		expect(moveSpot(on(0, 10), 'ArrowUp', sheet(0))).toEqual(on(0, 10));
	});
	it('leaves other keys alone', () => {
		expect(moveSpot(on(0, 10), 'a', sheet())).toBeNull();
	});
});
