import { expect, test } from 'vitest';
import { addPage } from './addPage.js';

const id = (x: { id: string }) => x.id;
const rows = (ids: string) => [...ids].map((x) => ({ id: x }));

test.each([
	['a page that follows on', 'ab', 'cd', 'abcd'],
	['rows pushed down by newer ones', 'abc', 'bcd', 'abcd'],
	['a page that repeats itself', 'a', 'bbc', 'abc'],
	['a first page that repeats itself', '', 'aba', 'ab'],
	['an empty page', 'ab', '', 'ab']
])('%s', (_, have, more, want) => {
	expect(addPage(rows(have), rows(more), id)).toEqual(rows(want));
});
