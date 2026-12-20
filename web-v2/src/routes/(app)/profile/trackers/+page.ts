import { getSyncProviders } from '#lib/api/index.js';
import { settle } from '#lib/manage/settle.js';
import { profileLoad } from '#lib/profile/load.js';

export const load = () =>
	profileLoad('trackers', async () => ({ trackers: await settle(getSyncProviders()) }));
