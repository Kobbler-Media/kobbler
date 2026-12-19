import type { Component } from 'svelte';
import Activity from '@lucide/svelte/icons/activity';
import Bookmark from '@lucide/svelte/icons/bookmark';
import Calendar from '@lucide/svelte/icons/calendar';
import Clock from '@lucide/svelte/icons/clock';
import Disc from '@lucide/svelte/icons/disc';
import Download from '@lucide/svelte/icons/download';
import HeartPulse from '@lucide/svelte/icons/heart-pulse';
import Inbox from '@lucide/svelte/icons/inbox';
import LayoutGrid from '@lucide/svelte/icons/layout-grid';
import Radio from '@lucide/svelte/icons/radio';
import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
import Tv from '@lucide/svelte/icons/tv';
import UserRound from '@lucide/svelte/icons/user-round';
import type { link } from '#lib/shell/link.js';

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
}

const LIVE_TV: MoreSection = {
	title: 'Live TV',
	items: [
		{ href: '/livetv', label: 'Guide', icon: Radio },
		{ href: '/livetv/iptv', label: 'IPTV channels', icon: Tv },
		{ href: '/livetv/recordings', label: 'Recordings', icon: Disc }
	]
};

/** The phone More tab: the account menu plus the places the bottom tabs leave out,
 *  gated exactly like src/lib/shell/AccountMenu.svelte. */
export function moreSections(r: Role): MoreSection[] {
	const sections: MoreSection[] = [
		// Live TV answers 403 on a kids profile (crates/db/src/kids.rs).
		...(r.isKids ? [] : [LIVE_TV]),
		{
			title: 'Yours',
			items: [
				{ href: '/watchlist', label: 'Watchlist', icon: Bookmark },
				{ href: '/calendar', label: 'Calendar', icon: Calendar },
				{ href: '/library', label: 'Library', icon: LayoutGrid }
			]
		}
	];
	if (r.canManage) {
		sections.push({
			title: 'Manage',
			items: [
				{ href: '/manage/downloads', label: 'Downloads', icon: Download },
				{ href: '/manage/sort', label: 'To sort', icon: Inbox },
				{ href: '/manage/wanted', label: 'Wanted', icon: Clock },
				{ href: '/manage/activity', label: 'Jobs and activity', icon: Activity },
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
				{ href: '/profile', label: 'Your profile', icon: UserRound }
			]
		});
	}
	return sections;
}
