import { describe, expect, it } from 'vitest';
import { toggleSelection } from './selection.js';

const order = ['a', 'b', 'c', 'd', 'e'];
describe('toggleSelection', () => {
	it.each([
		['adds one', [], 'b', null, false, ['b']],
		['removes one', ['b'], 'b', 'b', false, []],
		['shift selects the run', ['b'], 'd', 'b', true, ['b', 'c', 'd']],
		['shift backwards', [], 'a', 'c', true, ['a', 'b', 'c']],
		['shift clears the run when the clicked card was on', ['b', 'c', 'd'], 'd', 'b', true, []],
		['shift without anchor is a plain toggle', [], 'c', null, true, ['c']]
	] as const)('%s', (_, sel, id, anchor, shift, want) => {
		expect([...toggleSelection(new Set(sel), order, id, anchor, shift)].sort()).toEqual([...want]);
	});
});
