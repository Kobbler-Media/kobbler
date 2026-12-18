import { must } from '#lib/api/load.js';
import { getJobConcurrency } from '#lib/api/ops.js';
import { getSystemConfig } from '#lib/api/settings.js';

export async function load({ parent }) {
	await parent();
	const [config, jobs] = await Promise.all([must(getSystemConfig()), must(getJobConcurrency())]);
	return { config, jobs };
}
