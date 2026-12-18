import { listIngestQueue, listMediaRoots } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { gate } from '#lib/manage/gate.js';
import { sortFolders } from '#lib/settings/roots/sort/folders.js';

export async function load() {
	await gate('manage');
	const [roots, waiting] = await Promise.all([
		must(listMediaRoots()),
		must(listIngestQueue({ status: 'waiting', limit: 1 }))
	]);
	return { folders: sortFolders(roots), sentIn: waiting.total_groups };
}
