import { listPeople } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { PAGE_SIZE } from '#lib/library/movieList.js';

export async function load({ url }) {
	const q = (url.searchParams.get('q') ?? '').trim();
	return { q, page: await must(listPeople({ q: q || undefined, limit: PAGE_SIZE })) };
}
