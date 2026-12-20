import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
vi.mock('./client.js', async (real) => ({ ...(await real<object>()), request }));
const { bulkWanted, listWantedItems } = await import('./wanted.js');

/** A server holding `n` rows that hands out at most 1000 at a time. */
function serve(n: number) {
	const rows = Array.from({ length: n }, (_, i) => ({ kind: 'book', id: String(i) }));
	request.mockImplementation(async (url: string) => {
		const p = new URL(url, 'http://x').searchParams;
		const offset = Number(p.get('offset') ?? 0);
		return { items: rows.slice(offset, offset + Number(p.get('limit') ?? 1000)), total: n };
	});
}

describe('listWantedItems', () => {
	beforeEach(() => request.mockReset());
	it.each([
		[0, 1],
		[1000, 1],
		[2500, 3]
	])('gets all %i rows in %i calls', async (n, calls) => {
		serve(n);
		const items = await listWantedItems();
		expect(new Set(items.map((i) => i.id)).size).toBe(n);
		expect(request).toHaveBeenCalledTimes(calls);
	});

	it('drops a row that moved onto a later page meanwhile', async () => {
		request
			.mockResolvedValueOnce({ items: [{ kind: 'book', id: 'a' }], total: 1001 })
			.mockResolvedValueOnce({
				items: [
					{ kind: 'book', id: 'a' },
					{ kind: 'movie', id: 'a' }
				],
				total: 1002
			});
		expect((await listWantedItems()).map((i) => i.kind)).toEqual(['book', 'movie']);
	});
});

describe('bulkWanted', () => {
	it('sends at most 500 at a time and adds up the answers', async () => {
		request.mockReset().mockImplementation(async (_: string, init: { body: string }) => {
			const { items } = JSON.parse(init.body);
			return { done: items.length - 1, skipped: 1, failed: 0, results: items };
		});
		const items = Array.from({ length: 1201 }, (_, i) => ({
			kind: 'book' as const,
			id: String(i)
		}));
		const res = await bulkWanted('search', items);
		expect(request).toHaveBeenCalledTimes(3);
		expect([res.done, res.skipped, res.failed, res.results.length]).toEqual([1198, 3, 0, 1201]);
	});
});
