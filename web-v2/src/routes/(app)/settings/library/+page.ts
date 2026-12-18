import { errorText } from '@koblibs/ui';
import { getDiscoverWatchProviders } from '#lib/api/discover.js';
import { must } from '#lib/api/load.js';
import { getVisionHealth, listMediaRoots } from '#lib/api/media-roots.js';
import { getSubtitleProviders, getVideoMetadataProviders } from '#lib/api/providers.js';
import { getMetadataProviders, getSystemConfig } from '#lib/api/settings.js';

export async function load({ parent }) {
	await parent();
	const [config, roots, bookProviders, videoProviders, subtitleProviders, vision, watch] =
		await Promise.all([
			must(getSystemConfig()),
			must(listMediaRoots()),
			must(getMetadataProviders()),
			must(getVideoMetadataProviders()),
			must(getSubtitleProviders()),
			must(getVisionHealth()),
			// TMDB answers this list; without a TMDB key the rest of the page still works.
			getDiscoverWatchProviders().then(
				(r) => ({ ...r, error: '' }),
				(e: unknown) => ({
					providers: null,
					region: '',
					error: errorText(e, 'Streaming services could not be loaded.')
				})
			)
		]);
	return { config, roots, bookProviders, videoProviders, subtitleProviders, vision, watch };
}
