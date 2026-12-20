import { describe, expect, it, vi } from 'vitest';
import { EndlessList, type PageRequest } from './endless.svelte.js';
import { fromAround, fromStart } from './slice.js';

type Row = { id: string };

/** A server list of n titles paged by position, like the API's. */
function server(n: number) {
	const rows: Row[] = Array.from({ length: n }, (_, i) => ({ id: String(i) }));
	const fetch = vi.fn(async (r: PageRequest) => {
		let from = 0;
		if (r.around)
			from = Math.max(0, rows.findIndex((x) => x.id === r.around) - (r.around_before ?? 0));
		else if (r.cursor) from = Number(r.cursor);
		let to = Math.min(rows.length, from + r.limit);
		if (r.direction === 'backward') {
			to = Number(r.cursor);
			from = Math.max(0, to - r.limit);
		}
		return {
			items: rows.slice(from, to),
			next_cursor: to < rows.length ? String(to) : null,
			prev_cursor: from > 0 ? String(from) : null,
			total_count: r.cursor ? undefined : rows.length,
			offset: r.around ? from : undefined
		};
	});
	return { rows, fetch };
}
const open = async (n: number, at?: string) => {
	const s = server(n);
	const list = new EndlessList<Row>(s.fetch, true);
	if (at) list.use(s.fetch, true, fromAround(await s.fetch({ limit: 100, around: at })), n);
	else list.use(s.fetch, true, fromStart(await s.fetch({ limit: 100 })), n);
	s.fetch.mockClear();
	return { ...s, list };
};
const span = (l: EndlessList<Row>) => [l.slice.items[0]?.id, l.slice.items.at(-1)?.id];

describe('EndlessList', () => {
	it('grows forward to the end and then stops asking', async () => {
		const { list, fetch } = await open(250);
		await list.after();
		await list.after();
		expect(span(list)).toEqual(['0', '249']);
		expect(await list.after()).toBe(false);
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it('grows backward from a jump', async () => {
		const { list } = await open(1000, '500');
		await list.before();
		expect(span(list)).toEqual(['400', '599']);
		expect(list.slice.base).toBe(400);
	});

	it('asks once when both triggers fire together', async () => {
		const { list, fetch } = await open(500);
		await Promise.all([list.after(), list.after()]);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('reports a failed page and recovers on the next try', async () => {
		const { list, fetch } = await open(500);
		fetch.mockRejectedValueOnce(new Error('boom'));
		expect(await list.after()).toBe(false);
		expect(list.failed).toBe('after');
		expect(await list.after()).toBe(true);
		expect(list.failed).toBeNull();
	});

	it('drops a page that arrives after the list changed', async () => {
		const { list } = await open(500);
		const late = list.after();
		list.use(
			async () => ({ items: [], next_cursor: null }),
			true,
			fromStart({ items: [{ id: 'x' }], next_cursor: null }),
			1
		);
		await late;
		expect(span(list)).toEqual(['x', 'x']);
	});

	it('refreshes in place, taking in what changed', async () => {
		const { list, rows, fetch } = await open(1000, '500');
		rows.splice(502, 1);
		rows.splice(0, 1);
		await list.refresh('500');
		expect(list.slice.items.some((x) => x.id === '502')).toBe(false);
		expect(list.slice.items.some((x) => x.id === '500')).toBe(true);
		const at = list.slice.items.findIndex((x) => x.id === '500');
		expect(list.slice.base + at).toBe(499);
		expect(list.total).toBe(998);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('refreshes from the top without growing past what was held', async () => {
		const { list, rows } = await open(1000);
		rows.unshift({ id: 'new' });
		await list.refresh('0');
		expect(span(list)).toEqual(['new', '98']);
		expect(list.total).toBe(1001);
	});

	it('removes titles and counts them off', async () => {
		const { list } = await open(250);
		list.remove(new Set(['3', '4', 'nope']));
		expect(list.total).toBe(248);
	});

	it('loads everything for select all', async () => {
		const { list } = await open(1000, '500');
		expect(await list.all()).toBe(true);
		expect(list.slice.items).toHaveLength(1000);
		expect(list.slice.base).toBe(0);
	});
});
