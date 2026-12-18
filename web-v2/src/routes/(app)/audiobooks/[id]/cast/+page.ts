import { getBook } from '#lib/api/books.js';
import { getBookCast } from '#lib/api/cast.js';
import { ApiError } from '#lib/api/client.js';
import { maybe, must } from '#lib/api/load.js';

// The cast is admin-only on the server; anyone else gets the page's own notice, not an error page.
async function castOf(id: string) {
	try {
		return (await maybe(getBookCast(id))) ?? null;
	} catch (e) {
		if (e instanceof ApiError && e.status === 403) return null;
		throw e;
	}
}

export async function load({ params }) {
	const [book, cast] = await Promise.all([must(getBook(params.id)), must(castOf(params.id))]);
	return { book, cast };
}
