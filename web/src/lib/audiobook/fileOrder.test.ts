import { describe, expect, it } from 'vitest';
import { byFileName, moveItem, offersNameSort, sameOrder } from './fileOrder.js';

const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
const f = (id: string, file_name = id) => ({ id, file_name });

describe('moveItem', () => {
	it.each([
		['down one', 0, 1, ['b', 'a', 'c']],
		['up one', 2, 1, ['a', 'c', 'b']],
		['to the end', 0, 2, ['b', 'c', 'a']],
		['past the end', 0, 9, ['b', 'c', 'a']],
		['above the top', 2, -1, ['c', 'a', 'b']],
		['nowhere', 1, 1, ['a', 'b', 'c']],
		['from outside', 5, 0, ['a', 'b', 'c']]
	])('%s', (_, from, to, want) => {
		expect(moveItem(['a', 'b', 'c'], from, to)).toEqual(want);
	});
});

describe('byFileName', () => {
	it('sorts numbers by value and ignores case', () => {
		const files = [
			f('10', 'Part 10.mp3'),
			f('2', 'part 2.mp3'),
			f('1', 'Part 1.mp3'),
			f('intro', 'Intro.mp3')
		];
		expect(ids(byFileName(files))).toEqual(['intro', '1', '2', '10']);
	});

	it('leaves the input alone', () => {
		const files = [f('b'), f('a')];
		byFileName(files);
		expect(ids(files)).toEqual(['b', 'a']);
	});
});

describe('offersNameSort', () => {
	const file = (id: string, order_manual = false) => ({
		id,
		file_name: `Part ${id}.mp3`,
		order_manual
	});
	it.each([
		['files out of name order', [file('2'), file('1')], true],
		['files already in name order', [file('1'), file('2')], false],
		['a single file', [file('2')], false],
		['an order someone saved', [file('2', true), file('1', true)], false]
	])('%s', (_, files, want) => {
		expect(offersNameSort(files)).toBe(want);
	});
});

describe('sameOrder', () => {
	it.each([
		[[f('a'), f('b')], [f('a'), f('b')], true],
		[[f('a'), f('b')], [f('b'), f('a')], false],
		[[f('a')], [f('a'), f('b')], false]
	])('%j vs %j', (a, b, want) => {
		expect(sameOrder(a, b)).toBe(want);
	});
});
