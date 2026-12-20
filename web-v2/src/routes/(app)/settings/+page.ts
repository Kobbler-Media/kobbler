import { redirect } from '@sveltejs/kit';
import { findTarget } from '#lib/settings/groups.js';
import { targetHref } from '#lib/settings/places.js';

export async function load({ url, parent }) {
	await parent();
	const find = url.searchParams.get('find') ?? '';
	const target = findTarget(find);
	if (target) redirect(307, targetHref(target));
	return { missed: find };
}
