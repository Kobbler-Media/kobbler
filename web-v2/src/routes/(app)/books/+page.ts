import { getAvailableLetters, getBooks, getShelfItems, getShelves } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { apiParams, letterLookup, PAGE_SIZE, parseQuery } from '#lib/books/query.js';

export async function load({ url }) {
	const query = parseQuery(url.searchParams);
	const jump = letterLookup(query);
	const [list, shelves, letters] = await Promise.all([
		query.shelf
			? must(getShelfItems(query.shelf)).then((items) => ({
					items,
					next_cursor: null,
					total_count: items.length
				}))
			: must(getBooks(apiParams(query, {}, PAGE_SIZE))),
		getShelves(undefined, 200).then(
			(r) => r.items,
			() => []
		),
		// An empty list leaves every letter enabled, so a failed lookup costs nothing.
		jump
			? getAvailableLetters(jump.inLibrary, jump.format).catch(() => [] as string[])
			: ([] as string[])
	]);
	return { query, list, shelves, letters };
}
