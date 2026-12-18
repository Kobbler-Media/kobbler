import { getChatIdentities } from '#lib/api/chat.js';
import { must } from '#lib/api/load.js';
import { listNotificationAgents, listNotificationTypes } from '#lib/api/notifications.js';
import { getSystemConfig } from '#lib/api/settings.js';
import { getUsers } from '#lib/api/users.js';

export async function load({ parent }) {
	await parent();
	const [config, types, agents, chat, users] = await Promise.all([
		must(getSystemConfig()),
		must(listNotificationTypes()),
		must(listNotificationAgents()),
		must(getChatIdentities()),
		must(getUsers())
	]);
	return { publicUrl: config.public_url, types, agents, chat, users };
}
