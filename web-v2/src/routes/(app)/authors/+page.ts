import { getAuthors } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load({ url }) {
	const q = url.searchParams.get('q')?.trim() ?? '';
	const wanting = url.searchParams.get('wanting') === '1';
	const first = await must(
		getAuthors({
			search: q || undefined,
			wanting: wanting || undefined,
			include_no_books: wanting || undefined,
			format: 'ebook',
			limit: 60
		})
	);
	return { q, wanting, first };
}
