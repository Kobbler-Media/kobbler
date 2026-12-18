import { getSystemConfig } from '#lib/api/settings.js';
import { getSearchStatus } from '#lib/api/ops.js';
import { getVisionHealth } from '#lib/api/media-roots.js';
import { must } from '#lib/api/load.js';

export async function load({ parent }) {
	await parent();
	const [config, searchStatus, vision] = await Promise.all([
		must(getSystemConfig()),
		must(getSearchStatus()),
		must(getVisionHealth())
	]);
	return { config, searchStatus, vision };
}
