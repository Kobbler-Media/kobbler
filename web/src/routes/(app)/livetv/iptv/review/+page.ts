import { getIptvChannels, getIptvProviders } from '#lib/api/iptv.js';
import { must } from '#lib/api/load.js';
import { loadUnmatched } from '#lib/livetv/review/unmatched.js';
import { gate } from '#lib/manage/gate.js';
import { auth } from '#lib/state/auth.svelte.js';

export async function load() {
	await gate('manage');
	const [unmatched, hidden, providers] = await Promise.all([
		must(loadUnmatched()),
		must(getIptvChannels({ enabled: false, language: 'all', limit: 50 })),
		auth.isAdmin ? must(getIptvProviders()) : Promise.resolve([])
	]);
	return { unmatched, hidden, providers };
}
