import { loadIptv, loadTuner, type LiveQuery } from '#lib/livetv/loadLive.js';
import { availableSources, canUseTuners } from '#lib/livetv/sources.js';
import { pickSource } from '#lib/livetv/view.js';
import { auth } from '#lib/state/auth.svelte.js';
import type { Source } from '#lib/livetv/guide.js';

// Reads only the parameters that change what is fetched: the view, the day and the focused
// channel belong to the page, so switching them never reloads.
export async function load({ url }) {
	const asked = url.searchParams.get('source');
	const query: LiveQuery = {
		group: url.searchParams.get('group') ?? '',
		q: url.searchParams.get('q')?.trim() ?? '',
		allLanguages: url.searchParams.get('lang') === 'all'
	};
	const fetchers: Record<Source, (q: LiveQuery) => ReturnType<typeof loadTuner>> = {
		tuner: loadTuner,
		iptv: loadIptv
	};
	// Fetch the likely source at once instead of after finding out which ones exist.
	const guess: Source = asked !== 'iptv' && canUseTuners(await auth.role()) ? 'tuner' : 'iptv';
	const [has, first] = await Promise.all([availableSources(), fetchers[guess](query)]);
	const source = pickSource(asked, has);
	return {
		has,
		query,
		live: source && source !== guess ? await fetchers[source](query) : source ? first : null
	};
}
