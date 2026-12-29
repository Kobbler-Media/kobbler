import { getMyNotificationPrefs } from '#lib/api/index.js';
import { settle } from '#lib/manage/settle.js';
import { profileLoad } from '#lib/profile/load.js';

export const load = () =>
	profileLoad('alerts', async () => ({ prefs: await settle(getMyNotificationPrefs()) }));
