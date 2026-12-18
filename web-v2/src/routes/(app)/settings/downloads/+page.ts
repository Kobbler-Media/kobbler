import { listMediaRoots } from '#lib/api/media-roots.js';
import { getPlexStatus } from '#lib/api/plex.js';
import { getSystemConfig } from '#lib/api/settings.js';
import { getUsers } from '#lib/api/users.js';
import { must } from '#lib/api/load.js';

export async function load({ parent }) {
	await parent();
	const [config, roots, plex, users] = await Promise.all([
		must(getSystemConfig()),
		must(listMediaRoots()),
		must(getPlexStatus()),
		must(getUsers())
	]);
	return { config, roots, plex, users };
}
