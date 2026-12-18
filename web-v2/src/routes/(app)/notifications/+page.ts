import { getNotificationInbox } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { gate } from '#lib/manage/gate.js';

export const _PAGE = 30;

export async function load({ url }) {
	await gate('anyone');
	const unread = url.searchParams.get('show') === 'unread';
	const page = Math.max(0, Number(url.searchParams.get('page') ?? 0) || 0);
	const inbox = await must(
		getNotificationInbox({ limit: _PAGE, offset: page * _PAGE, unread_only: unread })
	);
	return { inbox, unread, page };
}
