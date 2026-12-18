import { describe, expect, it } from 'vitest';
import { toggleSelection } from './selection.js';

const order = ['a', 'b', 'c', 'd', 'e'];
const sel = (...ids: string[]) => new Set(ids);

describe('toggleSelection', () => {
	it.each<[string, Set<string>, string, string | null, boolean, string[]]>([
		['click adds', sel(), 'b', null, false, ['b']],
		['click removes', sel('b'), 'b', 'b', false, []],
		['shift extends forward from a selected anchor', sel('b'), 'd', 'b', true, ['b', 'c', 'd']],
		['shift extends backward', sel('d'), 'a', 'd', true, ['a', 'b', 'c', 'd']],
		[
			'shift from an unselected anchor clears the range',
			sel('a', 'c', 'd'),
			'c',
			'b',
			true,
			['a', 'd']
		],
		['shift without an anchor acts like a click', sel(), 'c', null, true, ['c']],
		['shift with a vanished anchor acts like a click', sel(), 'c', 'zz', true, ['c']]
	])('%s', (_, s, id, anchor, shift, out) => {
		const r = toggleSelection(s, order, id, anchor, shift);
		expect([...r.selected].sort()).toEqual(out);
		expect(r.anchor).toBe(id);
	});
});
