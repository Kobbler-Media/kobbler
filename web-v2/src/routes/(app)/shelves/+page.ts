import { getShelves } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load() {
	return { shelves: (await must(getShelves(undefined, 200))).items };
}
