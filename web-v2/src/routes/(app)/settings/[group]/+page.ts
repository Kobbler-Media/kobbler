import { error, redirect } from '@sveltejs/kit';
import { findTarget } from '#lib/settings/groups.js';
import { groupsInUse } from '#lib/settings/inUse.js';
import { targetHref } from '#lib/settings/places.js';

export async function load({ params, url, parent }) {
	await parent();
	const group = groupsInUse().find((g) => g.id === params.group);
	if (!group) error(404, 'There are no settings here.');
	const target = findTarget(url.searchParams.get('find') ?? '');
	if (target?.section) redirect(307, targetHref(target));
	return { group, barTitle: group.label };
}
