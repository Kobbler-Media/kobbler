import { errorText } from '@koblibs/ui';
import type { BulkDeleteResult, LibraryKind } from '#lib/api/types.js';

type DeleteBatch = (
	kind: LibraryKind,
	ids: string[],
	deleteFiles: boolean
) => Promise<BulkDeleteResult>;

/** Small, because files are deleted within the request and a show can hold hundreds. */
const BATCH: Record<LibraryKind, number> = { movie: 10, show: 1, book: 10 };

/** Deletes a batch at a time. A request that fails outright ends the run; what
 *  earlier batches did is still in the result. */
export async function deleteTitles(
	del: DeleteBatch,
	kind: LibraryKind,
	ids: string[],
	deleteFiles: boolean,
	onProgress: (done: number) => void = () => {}
): Promise<BulkDeleteResult & { error: string | null }> {
	const total: BulkDeleteResult = { deleted: 0, files_deleted: 0, bytes_freed: 0, failed: [] };
	for (let i = 0; i < ids.length; i += BATCH[kind]) {
		const batch = ids.slice(i, i + BATCH[kind]);
		try {
			const r = await del(kind, batch, deleteFiles);
			total.deleted += r.deleted;
			total.files_deleted += r.files_deleted;
			total.bytes_freed += r.bytes_freed;
			total.failed.push(...r.failed);
		} catch (e) {
			return { ...total, error: errorText(e, 'Delete failed') };
		}
		onProgress(i + batch.length);
	}
	return { ...total, error: null };
}
