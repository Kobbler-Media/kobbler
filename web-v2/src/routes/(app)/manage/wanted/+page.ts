import { getDownloads, listWantedItems } from '#lib/api/index.js';
import type { EnrichedDownload } from '#lib/api/wanted.js';
import { must } from '#lib/api/load.js';
import { gate } from '#lib/manage/gate.js';

export async function load() {
	await gate('manage');
	const [wanted, downloads] = await Promise.all([
		must(listWantedItems()),
		// Progress is a layer over the list; without Kobload the list still stands, and the
		// Downloads page is where an unreachable Kobload gets explained.
		getDownloads({ limit: 200 }).then(
			(r) => r.items,
			(): EnrichedDownload[] => []
		)
	]);
	return { entries: wanted.items, downloads };
}
