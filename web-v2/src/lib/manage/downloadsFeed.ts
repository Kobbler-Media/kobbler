import { getDownloads, type EnrichedDownload } from '#lib/api/wanted.js';
import { ACTIVE_STATUSES, mergeDownloads } from './downloads.js';

const PAGE = 100;

export interface DownloadsPage {
	items: EnrichedDownload[];
	cursor: string | null;
}

/** Everything still running, however old, with the newest page of history. */
export async function firstDownloads(): Promise<DownloadsPage> {
	const [active, recent] = await Promise.all([
		getDownloads({ limit: 200, status: ACTIVE_STATUSES.join(',') }),
		getDownloads({ limit: PAGE })
	]);
	return { items: mergeDownloads(active.items, recent.items), cursor: recent.next_cursor };
}

export async function olderDownloads(cursor: string): Promise<DownloadsPage> {
	const res = await getDownloads({ limit: PAGE, cursor });
	return { items: res.items, cursor: res.next_cursor };
}
