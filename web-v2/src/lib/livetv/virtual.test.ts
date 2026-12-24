import { describe, expect, it } from 'vitest';
import { growRange, lineRange } from './virtual.js';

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
