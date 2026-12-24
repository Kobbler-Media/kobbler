import { error, redirect } from '@sveltejs/kit';
import { link } from '#lib/shell/link.js';
import { TOPIC_DATA } from '#lib/settings/config.svelte.js';
import { groupsInUse } from '#lib/settings/inUse.js';
import { ELSEWHERE, topicFor } from '#lib/settings/topics.js';

export async function load({ params, parent, depends }) {
	depends(TOPIC_DATA);
	await parent();
	const group = groupsInUse().find((g) => g.id === params.group);
	const section = group?.sections.find((s) => s.id === params.topic);
	if (!group || !section) error(404, 'There are no settings here.');
	const away = ELSEWHERE[section.id as keyof typeof ELSEWHERE];
	if (away) redirect(307, link(away));
	const topic = topicFor(section.id);
	const [view, props] = await Promise.all([topic.view(), topic.load?.() ?? {}]);
	return { group, section, View: view.default, props, barTitle: section.title };
}
