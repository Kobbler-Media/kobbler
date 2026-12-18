import { getStremioAccount, getStremioKeys } from '#lib/api/discover.js';
import { getSystemConfig } from '#lib/api/settings.js';
import { must } from '#lib/api/load.js';

export async function load({ parent }) {
	await parent();
	const [config, account, keys] = await Promise.all([
		must(getSystemConfig()),
		must(getStremioAccount()),
		must(getStremioKeys())
	]);
	return { config, stremioAccount: account.account, stremioKeys: keys.keys };
}
