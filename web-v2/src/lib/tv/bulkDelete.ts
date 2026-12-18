import { errorText } from '@koblibs/ui';
import * as api from '#lib/api/index.js';

export interface DeleteRun {
	deleted: number;
	bytesFreed: number;
	failed: { id: string; title: string; reason: string }[];
	error: string | null;
}

/** One show per request: files go inside the request and a show can hold hundreds. A request
 *  that fails outright ends the run; what earlier ones did is still reported. */
export async function deleteShows(
	ids: string[],
	deleteFiles: boolean,
	onProgress: (done: number) => void = () => {}
): Promise<DeleteRun> {
	const run: DeleteRun = { deleted: 0, bytesFreed: 0, failed: [], error: null };
	for (const [i, id] of ids.entries()) {
		try {
			const r = await api.bulkDeleteTitles('show', [id], deleteFiles);
			run.deleted += r.deleted;
			run.bytesFreed += r.bytes_freed;
			run.failed.push(...r.failed);
		} catch (e) {
			run.error = errorText(e, 'Delete failed');
			return run;
		}
		onProgress(i + 1);
	}
	return run;
}
