import { describe, expect, it } from 'vitest';
import { append, EMPTY, fromAround, fromStart, prepend, without, type Slice } from './slice.js';

type Row = { id: string };
const rows = (...ids: string[]): Row[] => ids.map((id) => ({ id }));
const page = (ids: string[], next: string | null = null, prev: string | null = null) => ({
	items: rows(...ids),
	next_cursor: next,
	prev_cursor: prev
});
const idsOf = (s: Slice<Row>) => s.items.map((x) => x.id).join('');

describe('fromStart', () => {
	it('starts in the first column with nothing before it', () =>
		expect(fromStart(page(['a', 'b'], 'n', 'p'))).toEqual({
			items: rows('a', 'b'),
			next: 'n',
			prev: null,
			base: 0
		}));
});

describe('fromAround', () => {
	it.each([
		['deep in the list', { ...page(['i', 'j', 'k'], 'n', 'p'), offset: 41 }, 41],
		['at its start', { ...page(['a', 'k'], 'n'), offset: 0 }, 0]
	])('%s', (_, p, base) => expect(fromAround(p).base).toBe(base));
});

describe('append', () => {
	const s = fromStart(page(['a', 'b'], 'n1'));
	it('drops rows already held', () => {
		const r = append(s, page(['b', 'c'], 'n2'));
		expect(idsOf(r)).toBe('abc');
		expect(r.next).toBe('n2');
	});
	it('stops on an empty page whatever its cursor says', () =>
		expect(append(s, page([], 'n2')).next).toBeNull());
});

describe('prepend', () => {
	const s: Slice<Row> = fromAround({ ...page(['k', 'l'], 'n', 'p'), offset: 10 });
	it('counts back so nothing held changes column', () => {
		const r = prepend(s, page(['h', 'i', 'j'], 'x', 'p2'));
		expect(idsOf(r)).toBe('hijkl');
		expect(r).toMatchObject({ base: 7, prev: 'p2', next: 'n' });
	});
	it('counts only new rows', () => expect(prepend(s, page(['j', 'k'], null, 'p2')).base).toBe(9));
	it('lines up with the first column at the start of the list', () =>
		expect(prepend(s, page(['j'])).base).toBe(0));
	it('stops on an empty page', () =>
		expect(prepend(s, page([], null, 'p2'))).toMatchObject({ prev: null, base: 0 }));
});

describe('without', () => {
	it('drops the ids and keeps the cursors', () => {
		const r = without(fromStart(page(['a', 'b', 'c'], 'n')), new Set(['b']));
		expect(idsOf(r)).toBe('ac');
		expect(r.next).toBe('n');
	});
	it('is fine on an empty slice', () => expect(without(EMPTY, new Set(['a'])).items).toEqual([]));
});
