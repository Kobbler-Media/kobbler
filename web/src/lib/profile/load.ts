import { gate } from '#lib/manage/gate.js';
import { profileSection } from './pages.js';

/** Every profile page is for a grown-up profile and is named by the settings catalogue. */
export async function profileLoad<T extends object>(id: string, data: () => Promise<T>) {
	await gate('member');
	return { ...(await data()), barTitle: profileSection(id).title };
}
