import { getChatMemory } from '#lib/api/chat.js';
import { must } from '#lib/api/load.js';
import { profileLoad } from '#lib/profile/load.js';

export const load = () =>
	profileLoad('memory', async () => ({ memory: await must(getChatMemory()) }));
