import { gate } from '#lib/manage/gate.js';
import { serverConfig } from '#lib/settings/config.svelte.js';

// Checked here, not in the component, so no child load fires an admin request
// (and a 403 error page) for members first.
export async function load() {
	await gate('admin');
	await serverConfig.load();
}
