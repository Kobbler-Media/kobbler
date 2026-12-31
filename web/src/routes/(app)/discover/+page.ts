import { getDiscoverBrowse, getDiscoverListFilters } from '#lib/api/discover.js';
import { must } from '#lib/api/load.js';
import { browseSpec, rowParams } from '#lib/library/discoverLists.js';
import { readState } from '#lib/library/list/query.js';
import { auth } from '#lib/state/auth.svelte.js';

/** The rows are left to arrive: under new filters each of them is asked of TMDB. */
export async function load({ url }) {
	const filters = await must(getDiscoverListFilters());
	const spec = browseSpec(filters, auth.shown);
	const state = readState(url.searchParams, spec);
	const found = getDiscoverBrowse({ ...rowParams(state), owned: state.extras.owned });
	found.catch(() => {});
	return { filters, spec, state, found };
}
