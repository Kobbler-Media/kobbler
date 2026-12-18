import { redirect } from '@sveltejs/kit';
import { findTarget } from '#lib/settings/groups.js';
import { link } from '#lib/shell/link.js';

export async function load({ url, parent }) {
	await parent();
	const find = url.searchParams.get('find');
	const target = find ? findTarget(find) : undefined;
	if (find && target) redirect(307, link(target.group.href, { find }));
	return { missed: find && !target ? find : '' };
}
