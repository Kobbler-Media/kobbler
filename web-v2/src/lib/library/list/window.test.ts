import { describe, expect, it } from 'vitest';
import { itemsInRows, lead, placeAt, rowCount, rowOf, topFor, visibleRows } from './window.js';

const ids = (from: number, to: number) =>
	Array.from({ length: to - from }, (_, i) => String(from + i));

describe('lead', () => {
	it.each([
		[0, 5, 0],
		[7, 5, 2],
		[-1, 5, 4],
		[-5, 5, 0],
		[-12, 5, 3]
	])('base %i over %i columns', (base, cols, want) => expect(lead(base, cols)).toBe(want));
});

describe('rowOf and rowCount', () => {
	it.each([
		[10, 0, 5, 2],
		[11, 0, 5, 3],
		[1, -1, 5, 1],
		[2, -1, 5, 2],
		[0, -3, 5, 0]
	])('%i items at base %i in %i columns', (n, base, cols, want) =>
		expect(rowCount(n, base, cols)).toBe(want)
	);
	it('never moves an item to another column when earlier ones arrive', () => {
		const cols = 7;
		for (const added of [1, 6, 7, 60, 93]) {
			const before = (3 + lead(0, cols)) % cols;
			const after = (3 + added + lead(-added, cols)) % cols;
			expect(after).toBe(before);
		}
	});
});

describe('visibleRows', () => {
	it.each([
		['at the top', 0, 900, 100, 300, 2, [0, 5]],
		['in the middle', 3000, 900, 100, 300, 2, [8, 15]],
		['below the end', 90000, 900, 100, 300, 2, [99, 100]],
		['above the grid', -2000, 900, 100, 300, 2, [0, 0]],
		['not measured yet', 0, 900, 100, 0, 2, [0, 0]],
		['nothing to show', 0, 900, 0, 300, 2, [0, 0]]
	] as const)('%s', (_, top, vh, rows, rowH, over, want) =>
		expect(visibleRows(top, vh, rows, rowH, over)).toEqual(want)
	);
});

describe('itemsInRows', () => {
	it.each([
		[0, 2, 20, 0, 5, [0, 10]],
		[0, 1, 20, -2, 5, [0, 2]],
		[1, 3, 20, -2, 5, [2, 12]],
		[3, 9, 20, 0, 5, [15, 20]]
	] as const)('rows %i to %i of %i items, base %i', (a, b, n, base, cols, want) =>
		expect(itemsInRows(a, b, n, base, cols)).toEqual(want)
	);
});

describe('keeping the place', () => {
	const grid = { cols: 5, rowH: 300 };
	it('puts the same item at the same height after a prepend', () => {
		const place = placeAt(650, ids(100, 160), 0, grid)!;
		expect(place).toEqual({ id: '110', y: -50 });
		// 33 earlier items fill seven rows, one of them partly.
		expect(topFor(place, ids(67, 160), -33, grid)).toBe(650 + 7 * 300);
	});
	it('follows the item when the columns change', () => {
		const place = placeAt(650, ids(0, 60), 0, grid)!;
		expect(topFor(place, ids(0, 60), 0, { cols: 2, rowH: 400 })).toBe(5 * 400 + 50);
	});
	it('holds the first row when the view is above the grid', () => {
		expect(placeAt(-120, ids(0, 10), 0, grid)).toEqual({ id: '0', y: 120 });
	});
	it('is null when the item or the list is gone', () => {
		expect(topFor({ id: 'x', y: 0 }, ids(0, 10), 0, grid)).toBeNull();
		expect(placeAt(0, [], 0, grid)).toBeNull();
	});
	it('rowOf agrees with rowCount', () => expect(rowOf(9, -33, 5)).toBe(2));
});
