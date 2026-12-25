import { getNewReleaseFilters } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { loadList } from '#lib/library/list/section.js';
import { newReleases } from '#lib/library/newReleases.js';
import { auth } from '#lib/state/auth.svelte.js';

export async function load({ url }) {
	const section = newReleases(await must(getNewReleaseFilters()), auth.shown);
	return { section, list: await loadList(section, url) };
}
