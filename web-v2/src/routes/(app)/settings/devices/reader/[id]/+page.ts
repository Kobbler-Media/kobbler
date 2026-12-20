import { error } from '@sveltejs/kit';
import { getKindleAccount } from '#lib/api/kindle.js';
import { getAdminDevices, getDeviceActivity } from '#lib/api/kobo.js';
import { getUsers } from '#lib/api/users.js';
import { must } from '#lib/api/load.js';
import { listDeviceBooks } from '#lib/api/settings.js';
import { deviceTitle } from '#lib/settings/devices/devices.js';

export async function load({ params, parent }) {
	await parent();
	// No single-device endpoint: the admin list is the source of truth.
	const [devices, users, activity, books] = await Promise.all([
		must(getAdminDevices()),
		must(getUsers()),
		must(getDeviceActivity(params.id)),
		must(listDeviceBooks(params.id))
	]);
	const device = devices.find((d) => d.id === params.id);
	if (!device) error(404, 'That device is not in kobbler any more.');
	const kindle = device.device_type === 'kindle' ? await must(getKindleAccount()) : null;
	return { device, users, activity, books, kindle, barTitle: deviceTitle(device) };
}
