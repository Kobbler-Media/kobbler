import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '#lib/api/client.js';
import { deleteTitles } from './library-delete.js';

vi.mock('#lib/api/client.js', () => ({ bulkDeleteTitles: vi.fn() }));

const bulk = vi.mocked(api.bulkDeleteTitles);
const ids = Array.from({ length: 25 }, (_, i) => `id-${i}`);

describe('deleteTitles', () => {
  beforeEach(() => {
    bulk.mockReset();
  });

  it('sends every title once and adds the batches up', async () => {
    bulk.mockImplementation(async (_kind, batch) => ({
      deleted: batch.length - 1,
      files_deleted: batch.length,
      bytes_freed: 100,
      failed: [{ id: batch[0], title: batch[0], reason: 'locked' }]
    }));
    const progress: number[] = [];

    const result = await deleteTitles('movie', ids, true, (n) => progress.push(n));

    expect(bulk.mock.calls.flatMap((c) => c[1])).toEqual(ids);
    expect(bulk.mock.calls.every((c) => c[0] === 'movie' && c[2] === true)).toBe(true);
    expect(progress).toEqual([10, 20, 25]);
    expect(result).toMatchObject({ deleted: 22, files_deleted: 25, bytes_freed: 300, error: null });
    expect(result.failed).toHaveLength(3);
  });

  it('deletes shows one to a request', async () => {
    bulk.mockResolvedValue({ deleted: 1, files_deleted: 300, bytes_freed: 1, failed: [] });

    await deleteTitles('show', ids, true, () => {});

    expect(bulk.mock.calls.map((c) => c[1])).toEqual(ids.map((id) => [id]));
  });

  it('stops at a failed request and keeps what was already done', async () => {
    bulk
      .mockResolvedValueOnce({ deleted: 10, files_deleted: 10, bytes_freed: 5, failed: [] })
      .mockRejectedValueOnce(new Error('timeout'));

    const result = await deleteTitles('show', ids, true, () => {});

    expect(bulk).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ deleted: 10, bytes_freed: 5, error: 'timeout' });
  });
});
