import { error } from '@sveltejs/kit';
import { getShelfItems, getShelves } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

// There is no GET /shelves/{id}; the summary comes from the list.
export async function load({ params }) {
	const [shelves, books] = await Promise.all([
		must(getShelves(undefined, 200)),
		must(getShelfItems(params.id))
	]);
	const shelf = shelves.items.find((s) => s.id === params.id);
	if (!shelf) error(404, 'That shelf does not exist.');
	return { shelf, books };
}
