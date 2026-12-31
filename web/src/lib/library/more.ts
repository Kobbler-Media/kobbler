import type { Component } from 'svelte';
import Activity from '@lucide/svelte/icons/activity';
import Bookmark from '@lucide/svelte/icons/bookmark';
import Calendar from '@lucide/svelte/icons/calendar';
import Compass from '@lucide/svelte/icons/compass';
import Clock from '@lucide/svelte/icons/clock';
import Disc from '@lucide/svelte/icons/disc';
import Download from '@lucide/svelte/icons/download';
import HeartPulse from '@lucide/svelte/icons/heart-pulse';
import Inbox from '@lucide/svelte/icons/inbox';
import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
import UserRound from '@lucide/svelte/icons/user-round';
import type { link } from '#lib/shell/link.js';
import { inMenu, type Shown } from '#lib/shell/menu.js';

type Href = Parameters<typeof link>[0];

export interface MoreItem {
	href: Href;
	label: string;
	icon: Component;
}

export interface MoreSection {
	title: string;
	items: MoreItem[];
}

export interface Role {
	canManage: boolean;
	isAdmin: boolean;
	isKids: boolean;
	on: Shown;
}

const LIVE_TV: MoreSection = {
	title: 'Live TV',
	items: [{ href: '/livetv/recordings', label: 'Recordings', icon: Disc }]
};

const ACTIVITY: MoreItem = {
	href: '/manage/activity',
	label: 'Jobs and activity',
	icon: Activity
};

/** The phone More tab: the account menu plus the places the bottom tabs leave out,
 *  gated exactly like src/lib/shell/AccountMenu.svelte. */
export function moreSections(r: Role): MoreSection[] {
	const yours: MoreSection[] = [
		{
			title: 'Yours',
			items: [
				{ href: '/discover', label: 'Discover', icon: Compass },
				{ href: '/watchlist', label: 'Watchlist', icon: Bookmark },
				{ href: '/calendar', label: 'Calendar', icon: Calendar }
			]
		},
		LIVE_TV
	];
	const sections = yours
		.map((s) => ({ ...s, items: s.items.filter((i) => inMenu(i.href, r.on)) }))
		.filter((s) => s.items.length);
	if (r.canManage) {
		sections.push({
			title: 'Manage',
			items: [
				{ href: '/manage/downloads', label: 'Downloads', icon: Download },
				{ href: '/manage/sort', label: 'To sort', icon: Inbox },
				{ href: '/manage/wanted', label: 'Wanted', icon: Clock },
				ACTIVITY,
				...(r.isAdmin
					? [{ href: '/manage/health' as const, label: 'Server health', icon: HeartPulse }]
					: [])
			]
		});
	}
	if (!r.isKids) {
		sections.push({
			title: 'Account',
			items: [
				...(r.isAdmin
					? [{ href: '/settings' as const, label: 'Settings', icon: SlidersHorizontal }]
					: []),
				...(r.canManage ? [] : [ACTIVITY]),
				{ href: '/profile', label: 'Your profile', icon: UserRound }
			]
		});
	}
	return sections;
}
