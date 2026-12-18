import { getIptvProviders, getIptvSettings } from '#lib/api/iptv.js';
import { getLivetvTuners } from '#lib/api/livetv.js';
import { must } from '#lib/api/load.js';
import { getSystemConfig } from '#lib/api/settings.js';
import type { Provider } from '#lib/settings/livetv/providers.js';

export async function load({ parent }) {
	await parent();
	const [config, tuners, providers, iptvSettings] = await Promise.all([
		must(getSystemConfig()),
		must(getLivetvTuners()),
		must(getIptvProviders() as Promise<Provider[]>),
		must(getIptvSettings())
	]);
	return { config, tuners: tuners.items, providers, iptvSettings };
}
