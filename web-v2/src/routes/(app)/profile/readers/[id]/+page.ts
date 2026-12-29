import { gate } from '#lib/manage/gate.js';
import { ownDevices } from '#lib/settings/devices/devices.js';
import { loadDevice } from '#lib/settings/devices/load.js';
import { auth } from '#lib/state/auth.svelte.js';

export async function load({ params }) {
	await gate('member');
	return loadDevice(params.id, (all) => ownDevices(all, auth.me?.user_id));
}
