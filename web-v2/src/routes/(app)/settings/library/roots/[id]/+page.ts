import { getMediaRoot, listStatusCounts } from '#lib/api/media-roots.js';
import { must } from '#lib/api/load.js';

export async function load({ parent, params }) {
	await parent();
	const [root, counts] = await Promise.all([
		must(getMediaRoot(params.id)),
		must(listStatusCounts(params.id))
	]);
	return { root, counts: counts.counts, barTitle: root.name || root.path };
}
