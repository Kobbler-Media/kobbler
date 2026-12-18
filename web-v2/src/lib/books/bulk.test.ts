import { describe, expect, it } from 'vitest';
import { deleteInChunks } from './bulk.js';

const ids = Array.from({ length: 5 }, (_, i) => `b${i}`);

describe('deleteInChunks', () => {
	it('adds up every chunk and reports progress', async () => {
		const calls: string[][] = [];
		const progress: number[] = [];
		const r = await deleteInChunks(
			ids,
			async (c) => {
				calls.push(c);
				return {
					deleted: c.length - (c.includes('b3') ? 1 : 0),
					files_deleted: c.length,
					bytes_freed: 10,
					failed: c.includes('b3') ? [{ id: 'b3', title: 'T', reason: 'busy' }] : []
				};
			},
			(n) => progress.push(n),
			2
		);
		expect(calls).toEqual([['b0', 'b1'], ['b2', 'b3'], ['b4']]);
		expect(progress).toEqual([2, 4, 5]);
		expect(r).toEqual({
			deleted: 4,
			files_deleted: 5,
			bytes_freed: 30,
			failed: [{ id: 'b3', title: 'T', reason: 'busy' }]
		});
	});

	it('stops at a failed request and keeps what was done', async () => {
		let n = 0;
		const r = await deleteInChunks(
			ids,
			async (c) => {
				if (n++ === 1) throw Object.assign(new Error('database error'), { status: 503 });
				return { deleted: c.length, files_deleted: 0, bytes_freed: 0, failed: [] };
			},
			undefined,
			2
		);
		expect(r).toMatchObject({ deleted: 2, error: 'request failed' });
	});
});
