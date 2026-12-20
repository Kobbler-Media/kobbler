import { getAdminDevices } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { profileLoad } from '#lib/profile/load.js';

export const load = () =>
	profileLoad('readers', async () => ({ devices: await must(getAdminDevices()) }));
