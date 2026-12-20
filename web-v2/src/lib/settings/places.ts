import type { SettingHit } from '#lib/api/search.js';
import { profilePage } from '#lib/profile/pages.js';
import { link, route, type StaticRoute } from '#lib/shell/link.js';
import { findTarget, type FindTarget } from './groups.js';

export const groupHref = (group: string) => route('/settings/[group]', { group });

export const topicHref = (group: string, topic: string, find?: string) =>
	route('/settings/[group]/[topic]', { group, topic }, { find });

export function targetHref(t: FindTarget): string {
	return t.section ? topicHref(t.group.id, t.section.id, t.field?.key) : groupHref(t.group.id);
}

/** The API answers with "<group path>?find=<key or section id>"; here each section has a page. */
export function settingHref(h: Pick<SettingHit, 'path'>): string {
	const [path, qs] = h.path.split('?');
	const find = new URLSearchParams(qs).get('find') ?? '';
	if (path === '/profile') return link(profilePage(find));
	const target = findTarget(find);
	return target ? targetHref(target) : link(path as StaticRoute);
}

/** Where it lives, for the line under its name. */
export function settingPlace(
	h: Pick<SettingHit, 'kind' | 'group_label' | 'section_title'>
): string {
	if (h.kind === 'field' && h.section_title) return `${h.group_label} · ${h.section_title}`;
	return h.kind === 'group' ? 'Settings' : h.group_label;
}
