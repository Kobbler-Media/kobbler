import { error } from '@sveltejs/kit';
import { getKindleAccount } from '#lib/api/kindle.js';
import { getAdminDevices, getDeviceActivity } from '#lib/api/kobo.js';
import { must } from '#lib/api/load.js';
import { listDeviceBooks } from '#lib/api/settings.js';
import type { DeviceSummary } from '#lib/api/types.js';
import { deviceTitle } from './devices.js';

/** What a device's page shows; `among` narrows the list it may come from. */
export async function loadDevice(
	id: string,
	among: (all: DeviceSummary[]) => DeviceSummary[] = (all) => all
) {
	// No single-device endpoint: the list is the source of truth.
	const device = among(await must(getAdminDevices())).find((d) => d.id === id);
	if (!device) error(404, 'That device is not in kobbler any more.');
	const [activity, books, kindle] = await Promise.all([
		must(getDeviceActivity(id)),
		must(listDeviceBooks(id)),
		device.device_type === 'kindle' ? must(getKindleAccount()) : null
	]);
	return { device, activity, books, kindle, barTitle: deviceTitle(device) };
}
