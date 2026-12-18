import { getDashboard } from '#lib/api/home.js';
import { listAudiobooks } from '#lib/api/audiobooks.js';
import { must } from '#lib/api/load.js';

export async function load({ url }) {
	const sort = url.searchParams.get('sort') === 'recent' ? 'created_at' : 'title';
	const [page, dashboard] = await Promise.all([
		must(listAudiobooks({ sort, limit: 60 })),
		must(getDashboard())
	]);
	return { page, readNext: dashboard.read_next, sort };
}
