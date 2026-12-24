import { describe, expect, it } from 'vitest';
import { dragged, pressAt, slidTo, wayOf } from './gesture.js';

const at = (x: number, y = 200) => pressAt(x, y, 900, 400);

describe('pressAt', () => {
	it.each([
		[100, 'left'],
		[450, 'middle'],
		[800, 'right']
	])('%i is the %s third', (x, side) => expect(at(x)?.side).toBe(side));

	it.each([
		['left', 10, 200],
		['right', 890, 200],
		['top', 450, 10],
		['bottom', 450, 390]
	])('leaves the %s edge to the phone', (_n, x, y) => expect(at(x, y)).toBeNull());
});

describe('wayOf', () => {
	it('decides nothing before 12 pixels', () => expect(wayOf(at(100)!, 108, 206)).toBeNull());
	it.each([
		['up on the left is brightness', 100, 0, -20, 'brightness'],
		['up on the right is volume', 800, 0, -20, 'volume'],
		['up in the middle is nothing', 450, 0, -20, 'nothing'],
		['sideways is sideways anywhere', 100, 20, 5, 'across']
	])('%s', (_n, x, dx, dy, want) => {
		expect(wayOf(at(x)!, x + dx, 200 + dy)).toBe(want);
	});
});

it('drags a level by how far the thumb went, and stops at the ends', () => {
	const p = at(800)!;
	expect(dragged(0.5, p, 200 - 55)).toBe(0.75);
	expect(dragged(0.5, p, 0)).toBe(1);
	expect(dragged(0.5, p, 390, 0.2)).toBe(0.2);
});

it('slides through the video inside its ends', () => {
	const p = at(450)!;
	expect(slidTo(600, p, 480, 3000)).toBe(630);
	expect(slidTo(10, p, 400, 3000)).toBe(0);
});
