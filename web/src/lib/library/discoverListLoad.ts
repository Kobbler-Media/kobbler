import { findStudios, getDiscoverListFilters, type DiscoverListName } from '#lib/api/discover.js';
import { must } from '#lib/api/load.js';
import { auth } from '#lib/state/auth.svelte.js';
import { discoverList, filtersFor, listTitle, rowParams } from './discoverLists.js';
import { loadList } from './list/section.js';

export const loadDiscoverList =
	(name: DiscoverListName) =>
	async ({ url }: { url: URL }) => {
		const filters = filtersFor(await must(getDiscoverListFilters()), url.searchParams);
		const section = discoverList(name, filters, auth.shown);
		const list = await loadList(section, url);
		const { studio } = list.state.extras;
		const listed = !studio || filters.studios.some((s) => String(s.id) === studio);
		const studios = listed ? filters.studios : await findStudios({ ids: studio }).catch(() => []);
		const title = listTitle(name, list.state, { ...filters, studios });
		return { section, list, params: rowParams(list.state, filters), title, barTitle: title };
	};
