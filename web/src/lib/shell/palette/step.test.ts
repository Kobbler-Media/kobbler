import { describe, expect, it } from 'vitest';
import { step, type Direction } from './step.js';

// Two lines of posters, three and two, then two rows.
const boxes = [
	[0, 0],
	[10, 0],
	[20, 0],
	[0, 5],
	[10, 5],
	[1, 9],
	[1, 12]
].map(([x, y]) => ({ x, y }));

describe('step', () => {
	it.each<[string, number, Direction, number]>([
		['along the line', 0, 'right', 1],
		['not past its end', 2, 'right', 2],
		['not before its start', 3, 'left', 3],
		['down a column', 1, 'down', 4],
		['down to the nearest where a line is short', 2, 'down', 4],
		['from posters to a row', 4, 'down', 5],
		['row by row', 5, 'down', 6],
		['back up to the nearest poster', 5, 'up', 3],
		['stays on the last', 6, 'down', 6],
		['stays on the first', 1, 'up', 1],
		['in from nothing', -1, 'down', 0]
	])('%s', (_, at, to, want) => expect(step(boxes, at, to)).toBe(want));

	it('has nowhere to go without results', () => expect(step([], -1, 'down')).toBe(-1));
});
