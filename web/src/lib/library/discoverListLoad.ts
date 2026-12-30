import { getDiscoverListFilters, type DiscoverListName } from '#lib/api/discover.js';
import { must } from '#lib/api/load.js';
import { auth } from '#lib/state/auth.svelte.js';
import { discoverList } from './discoverLists.js';
import { loadList } from './list/section.js';

export const loadDiscoverList =
	(name: DiscoverListName) =>
	async ({ url }: { url: URL }) => {
		const section = discoverList(name, await must(getDiscoverListFilters()), auth.shown);
		return { section, list: await loadList(section, url) };
	};
