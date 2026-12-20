import { getSessions } from '#lib/api/auth.js';
import { settle } from '#lib/manage/settle.js';
import { profileLoad } from '#lib/profile/load.js';

export const load = () =>
	profileLoad('signedin', async () => ({ sessions: await settle(getSessions()) }));
