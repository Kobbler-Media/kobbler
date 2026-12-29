import { describe, expect, it, vi } from 'vitest';
import { deleteTitles } from './bulkDelete.js';

const ok = (n: number) => ({ deleted: n, files_deleted: n, bytes_freed: n * 10, failed: [] });

describe('deleteTitles', () => {
	it('batches movies by ten and sums the results', async () => {
		const del = vi.fn(async (_k: string, ids: string[]) => ok(ids.length));
		const progress: number[] = [];
		const ids = Array.from({ length: 23 }, (_, i) => String(i));
		const r = await deleteTitles(del, 'movie', ids, true, (n) => progress.push(n));
		expect(del).toHaveBeenCalledTimes(3);
		expect(del.mock.calls[0]).toEqual(['movie', ids.slice(0, 10), true]);
		expect(progress).toEqual([10, 20, 23]);
		expect(r).toMatchObject({ deleted: 23, bytes_freed: 230, error: null });
	});
	it('stops at the first failed request and keeps what was done', async () => {
		const del = vi
			.fn()
			.mockResolvedValueOnce({ ...ok(1), failed: [{ id: 'x', title: 'X', reason: 'busy' }] })
			.mockRejectedValueOnce(Object.assign(new Error('boom'), { status: 409 }));
		const r = await deleteTitles(del, 'show', ['a', 'b', 'c'], false);
		expect(del).toHaveBeenCalledTimes(2);
		expect(r).toMatchObject({ deleted: 1, error: 'boom', failed: [{ id: 'x' }] });
	});
});
