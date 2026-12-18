import { searchAllTranscripts, unifiedSearch } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { SEARCH_STEP } from '#lib/library/searchPage.js';

export async function load({ url }) {
	const p = url.searchParams;
	const q = (p.get('q') ?? '').trim();
	const add = p.get('add') === '1';
	const find = q && !add;
	// Passages are extra: when their search fails the page still shows titles and says so.
	const [res, passages] = await Promise.all([
		find ? must(unifiedSearch(q, SEARCH_STEP)) : null,
		find ? searchAllTranscripts(q).catch(() => null) : []
	]);
	return {
		q,
		add,
		section: p.get('in'),
		kind: p.get('kind'),
		provider: p.get('provider'),
		res,
		passages
	};
}
