import { redirect } from '@sveltejs/kit';
import { getDiscoverDetail } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { libraryHref } from '#lib/library/discoverDetail.js';

export async function load({ params }) {
	const { mediaType, provider, providerId } = params;
	const detail = await must(getDiscoverDetail(mediaType, provider, providerId));
	const owned = detail.library_id ? libraryHref(mediaType, detail.library_id) : null;
	if (owned) redirect(307, owned);
	return { detail, mediaType, provider, providerId };
}
