import { getAuthor, getAuthorBooks } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load({ params }) {
	const [author, books] = await Promise.all([
		must(getAuthor(params.id)),
		must(getAuthorBooks(params.id, true))
	]);
	return { author, books };
}
