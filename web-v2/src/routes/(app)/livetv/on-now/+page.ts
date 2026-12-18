import { getLivetvOnNow } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load() {
	return { onNow: await must(getLivetvOnNow()) };
}
