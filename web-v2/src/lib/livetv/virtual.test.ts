import { describe, expect, it } from 'vitest';
import { cellsIn, growRange, layoutSections, lineRange, visibleLines } from './virtual.js';

describe('lineRange', () => {
	it.each([
		[0, 600, 60, 100, 2, 0, 12],
		[600, 1200, 60, 100, 2, 8, 22],
		[5700, 6300, 60, 100, 2, 93, 100],
		[0, 600, 60, 3, 2, 0, 3],
		[9000, 9600, 60, 10, 2, 10, 10]
	])('%s..%s', (start, end, size, count, over, from, to) =>
		expect(lineRange(start, end, size, count, over)).toEqual({ from, to })
	);
});

describe('growRange', () => {
	it.each([
		['starts at the top of a jump', [0, 10], [50, 62], 4, [50, 54]],
		['adds below', [0, 10], [3, 15], 4, [3, 14]],
		['adds above', [10, 20], [4, 16], 4, [6, 16]],
		['spends what is left above', [10, 20], [4, 21], 4, [7, 21]],
		['settles', [4, 16], [4, 16], 4, [4, 16]],
		['starts from nothing', [0, 0], [0, 12], 5, [0, 5]]
	])('%s', (_, cur, want, step, out) => {
		const r = (p: number[]) => ({ from: p[0], to: p[1] });
		expect(growRange(r(cur), r(want), step)).toEqual(r(out));
	});
	it('always arrives', () => {
		const want = { from: 40, to: 61 };
		let cur = { from: 0, to: 12 };
		let frames = 0;
		while ((cur.from !== want.from || cur.to !== want.to) && frames < 50) {
			cur = growRange(cur, want, 4);
			frames++;
		}
		expect(frames).toBe(6);
	});
});

describe('sections', () => {
	const l = layoutSections(
		[
			{ id: 'fav', label: 'Favourites', count: 3 },
			{ id: 'recent', label: 'Recent', count: 0 },
			{ id: 'all', label: 'All', count: 101 }
		],
		2,
		50,
		40
	);
	it('stacks and drops empty ones', () => {
		expect(l.sections.map((s) => [s.id, s.top, s.line, s.lines])).toEqual([
			['fav', 0, 0, 2],
			['all', 140, 2, 51]
		]);
		expect(l.height).toBe(140 + 40 + 51 * 50);
	});
	it.each([
		[0, 100, 0, 0, 2],
		[0, 300, 0, 0, 5],
		[200, 400, 0, 2, 7],
		[200, 400, 1, 1, 8],
		[2600, 9000, 2, 48, 53]
	])('%s..%s over %s', (start, end, over, from, to) =>
		expect(visibleLines(l, start, end, over)).toEqual({ from, to })
	);
	it('lists the cells of a range', () => {
		expect(cellsIn(l, { from: 1, to: 3 })).toEqual([
			{ section: 'fav', index: 2, col: 0, top: 90 },
			{ section: 'all', index: 0, col: 0, top: 180 },
			{ section: 'all', index: 1, col: 1, top: 180 }
		]);
		expect(cellsIn(l, { from: 52, to: 53 })).toHaveLength(1);
	});
});
