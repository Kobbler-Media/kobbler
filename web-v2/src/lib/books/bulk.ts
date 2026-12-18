import { errorText } from '@koblibs/ui';
import type { BulkDeleteResult } from '#lib/api/types.js';

export interface DeleteOutcome extends BulkDeleteResult {
	/** Set when a request failed outright; later chunks were not attempted. */
	error?: string;
}

/** Deletes in chunks so a large selection shows progress and a failing
 *  request stops the run instead of losing every result before it. */
export async function deleteInChunks(
	ids: string[],
	run: (chunk: string[]) => Promise<BulkDeleteResult>,
	onProgress: (done: number) => void = () => {},
	size = 25
): Promise<DeleteOutcome> {
	const out: DeleteOutcome = { deleted: 0, files_deleted: 0, bytes_freed: 0, failed: [] };
	for (let i = 0; i < ids.length; i += size) {
		const chunk = ids.slice(i, i + size);
		try {
			const r = await run(chunk);
			out.deleted += r.deleted;
			out.files_deleted += r.files_deleted;
			out.bytes_freed += r.bytes_freed;
			out.failed.push(...r.failed);
		} catch (e) {
			out.error = errorText(e, 'request failed');
			break;
		}
		onProgress(Math.min(ids.length, i + size));
	}
	return out;
}
