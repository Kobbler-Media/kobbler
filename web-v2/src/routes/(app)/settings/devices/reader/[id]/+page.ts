import { must } from '#lib/api/load.js';
import { getUsers } from '#lib/api/users.js';
import { loadDevice } from '#lib/settings/devices/load.js';

export async function load({ params, parent }) {
	await parent();
	const [device, users] = await Promise.all([loadDevice(params.id), must(getUsers())]);
	return { ...device, users };
}
