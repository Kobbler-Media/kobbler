import { getDiscoverDetail } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';

export async function load({ params }) {
	const detail = await must(
		getDiscoverDetail(params.mediaType, params.provider, params.providerId)
	);
	return {
		detail,
		mediaType: params.mediaType,
		provider: params.provider,
		providerId: params.providerId
	};
}
