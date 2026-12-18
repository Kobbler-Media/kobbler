import { describe, expect, it, vi } from 'vitest';

const bulkDeleteTitles = vi.fn();
vi.mock('#lib/api/index.js', () => ({
	bulkDeleteTitles: (...a: unknown[]) => bulkDeleteTitles(...a)
}));

const { deleteShows } = await import('./bulkDelete.js');

describe('deleteShows', () => {
	it('deletes one show per request and totals the results', async () => {
		bulkDeleteTitles.mockReset();
		bulkDeleteTitles
			.mockResolvedValueOnce({ deleted: 1, files_deleted: 3, bytes_freed: 100, failed: [] })
			.mockResolvedValueOnce({
				deleted: 0,
				files_deleted: 0,
				bytes_freed: 0,
				failed: [{ id: 'b', title: 'B', reason: 'busy' }]
			});
		const progress: number[] = [];
		const r = await deleteShows(['a', 'b'], true, (n) => progress.push(n));
		expect(bulkDeleteTitles.mock.calls).toEqual([
			['show', ['a'], true],
			['show', ['b'], true]
		]);
		expect(r).toEqual({
			deleted: 1,
			bytesFreed: 100,
			failed: [{ id: 'b', title: 'B', reason: 'busy' }],
			error: null
		});
		expect(progress).toEqual([1, 2]);
	});

	it('stops at the first failed request and keeps what was done', async () => {
		bulkDeleteTitles.mockReset();
		bulkDeleteTitles
			.mockResolvedValueOnce({ deleted: 1, files_deleted: 0, bytes_freed: 0, failed: [] })
			.mockRejectedValueOnce(Object.assign(new Error('boom'), { status: 409 }));
		const r = await deleteShows(['a', 'b', 'c'], false);
		expect(bulkDeleteTitles).toHaveBeenCalledTimes(2);
		expect(r).toMatchObject({ deleted: 1, error: 'boom' });
	});
});
