import * as api from '#lib/api/client.js';
import type { LibraryKind, BulkDeleteResult } from '#lib/types.js';

/** Small, because files are deleted within the request and a show can hold hundreds. */
const BATCH_SIZE: Record<LibraryKind, number> = { movie: 10, show: 1, book: 10 };

/**
 * Delete titles a batch at a time, reporting how many have been dealt with. A request that
 * fails outright ends the run; what earlier batches did is in the result either way.
 */
export async function deleteTitles(
  kind: LibraryKind,
  ids: string[],
  deleteFiles: boolean,
  onProgress: (done: number) => void
): Promise<BulkDeleteResult & { error: string | null }> {
  const total: BulkDeleteResult = { deleted: 0, files_deleted: 0, bytes_freed: 0, failed: [] };
  for (let i = 0; i < ids.length; i += BATCH_SIZE[kind]) {
    const batch = ids.slice(i, i + BATCH_SIZE[kind]);
    try {
      const result = await api.bulkDeleteTitles(kind, batch, deleteFiles);
      total.deleted += result.deleted;
      total.files_deleted += result.files_deleted;
      total.bytes_freed += result.bytes_freed;
      total.failed.push(...result.failed);
    } catch (e) {
      return { ...total, error: e instanceof Error ? e.message : 'Failed to delete' };
    }
    onProgress(i + batch.length);
  }
  return { ...total, error: null };
}
