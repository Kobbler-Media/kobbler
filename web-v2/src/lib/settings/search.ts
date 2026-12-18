import type { SettingHit } from '#lib/api/search.js';
import { link, type StaticRoute } from '#lib/shell/link.js';

/** Paths come from the settings catalogue; catalog.test.ts checks each one is a route here. */
export function settingHref(h: Pick<SettingHit, 'path'>): string {
	const [path, qs = ''] = h.path.split('?');
	return link(path as StaticRoute, Object.fromEntries(new URLSearchParams(qs)));
}

/** Where it lives, for the line under its name. */
export function settingPlace(
	h: Pick<SettingHit, 'kind' | 'group_label' | 'section_title'>
): string {
	if (h.kind === 'field' && h.section_title) return `${h.group_label} · ${h.section_title}`;
	return h.kind === 'group' ? 'Settings' : h.group_label;
}
