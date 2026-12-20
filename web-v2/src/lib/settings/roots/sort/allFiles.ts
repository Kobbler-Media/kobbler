import { getMediaRootInbox, listMediaRootFilesLite } from '#lib/api/media-roots.js';
import type { MediaRoot, MediaRootFileLite } from '#lib/api/types.js';
import { markDuplicates, toRow, toSettledRow, type SortFilter, type SortRow } from './inbox.js';

const PAGE = 5000;

/** Every file of a media folder, the waiting ones first so the page can draw before the library's thousands arrive. */
export async function loadAllFiles(
	root: MediaRoot,
	onrows: (rows: SortRow[], done: boolean) => void
): Promise<void> {
	const { items } = await getMediaRootInbox(root.id);
	const waiting = items.map((i) => toRow(i, root.path, root.media_type));
	const settled: SortRow[] = [];
	const send = (done: boolean) =>
		onrows(markDuplicates([...waiting, ...settled], root.media_type), done);
	send(false);
	for (const status of ['added', 'ignored']) {
		let page: MediaRootFileLite[];
		let offset = 0;
		do {
			page = (await listMediaRootFilesLite(root.id, { status, limit: PAGE, offset })).items;
			settled.push(...page.map((f) => toSettledRow(f, root.path, root.media_type)));
			offset += PAGE;
		} while (page.length === PAGE);
	}
	send(true);
}

const FROM_STATUS: Record<string, SortFilter> = {
	review: 'ready',
	ambiguous: 'check',
	unmatched: 'none',
	pending: 'busy',
	identified: 'busy',
	added: 'added',
	ignored: 'ignored'
};

/** The list filter for one of the server's file statuses. */
export function filterForStatus(status: string): SortFilter {
	return FROM_STATUS[status] ?? 'all';
}
