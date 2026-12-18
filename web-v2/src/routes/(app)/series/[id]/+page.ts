import { getSeriesBooks, getSeriesById } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load({ params }) {
	const [series, books] = await Promise.all([
		must(getSeriesById(params.id)),
		must(getSeriesBooks(params.id, true))
	]);
	return { series, books };
}
