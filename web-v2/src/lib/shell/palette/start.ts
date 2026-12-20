import Download from '@lucide/svelte/icons/download';
import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
import Clock from '@lucide/svelte/icons/clock';
import { primaryNav, secondaryNav, type NavItem } from '#lib/shell/nav.js';
import { forProfile } from '#lib/shell/navGate.js';
import type { Access } from './pages.js';
import type { ResultItem } from './results.js';
import { scopeDef, type Scope } from './scopes.js';

/** Before anything is typed: the places people go most. */
export function quickJumps(
	access: Access,
	isKids: boolean
): Pick<NavItem, 'href' | 'label' | 'icon'>[] {
	return [
		...forProfile([...primaryNav, ...secondaryNav], isKids),
		...(access.canManage
			? [
					{ href: '/manage/downloads' as const, label: 'Downloads', icon: Download },
					{ href: '/manage/wanted' as const, label: 'Wanted', icon: Clock }
				]
			: []),
		...(access.isAdmin
			? [{ href: '/settings' as const, label: 'Settings', icon: SlidersHorizontal }]
			: [])
	];
}

/** Recent picks that belong to a scope. */
export function recentsIn(list: ResultItem[], scope: Scope): ResultItem[] {
	if (scope === 'all') return list;
	const types = scopeDef(scope).types ?? [];
	return list.filter((i) => {
		const type = i.key.split(':')[0];
		if (scope === 'settings' && type === 'setting') return true;
		if (type === 'book' && i.kind === 'Audiobook') return scope === 'audiobooks';
		return scope !== 'audiobooks' && types.some((t) => t === type);
	});
}

export const QUESTIONS = [
	'What should I watch tonight?',
	'What did I leave half finished?',
	'Find me something short and funny',
	'What has been added this week?'
];
