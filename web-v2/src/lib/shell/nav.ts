import type { Component } from 'svelte';
import BookOpen from '@lucide/svelte/icons/book-open';
import Bookmark from '@lucide/svelte/icons/bookmark';
import Calendar from '@lucide/svelte/icons/calendar';
import Clapperboard from '@lucide/svelte/icons/clapperboard';
import Headphones from '@lucide/svelte/icons/headphones';
import House from '@lucide/svelte/icons/house';
import Library from '@lucide/svelte/icons/library';
import Radio from '@lucide/svelte/icons/radio';
import Search from '@lucide/svelte/icons/search';
import Trophy from '@lucide/svelte/icons/trophy';
import Tv from '@lucide/svelte/icons/tv';
import Ellipsis from '@lucide/svelte/icons/ellipsis';
import type { link } from './link.js';

type Href = Parameters<typeof link>[0];

export interface NavItem {
	href: Href;
	label: string;
	icon: Component;
}

export const primaryNav: NavItem[] = [
	{ href: '/', label: 'Home', icon: House },
	{ href: '/movies', label: 'Movies', icon: Clapperboard },
	{ href: '/tv', label: 'TV shows', icon: Tv },
	{ href: '/books', label: 'Books', icon: BookOpen },
	{ href: '/audiobooks', label: 'Audiobooks', icon: Headphones },
	{ href: '/sports', label: 'Sports', icon: Trophy },
	{
		href: '/livetv',
		label: 'Live TV',
		icon: Radio
	}
];

export const secondaryNav: NavItem[] = [
	{ href: '/watchlist', label: 'Watchlist', icon: Bookmark },
	{ href: '/calendar', label: 'Calendar', icon: Calendar }
];

/** Search is a layer over the page, so its tab opens that instead of going anywhere. */
export interface SearchTab {
	href: null;
	label: string;
	icon: Component;
}

export const phoneTabs: (NavItem | SearchTab)[] = [
	{ href: '/', label: 'Home', icon: House },
	{ href: null, label: 'Search', icon: Search },
	{ href: '/library', label: 'Library', icon: Library },
	{ href: '/livetv', label: 'Live', icon: Radio },
	{ href: '/more', label: 'More', icon: Ellipsis }
];
