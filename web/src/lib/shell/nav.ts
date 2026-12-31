import type { Component } from 'svelte';
import BookOpen from '@lucide/svelte/icons/book-open';
import Bookmark from '@lucide/svelte/icons/bookmark';
import Calendar from '@lucide/svelte/icons/calendar';
import Compass from '@lucide/svelte/icons/compass';
import Clapperboard from '@lucide/svelte/icons/clapperboard';
import Headphones from '@lucide/svelte/icons/headphones';
import House from '@lucide/svelte/icons/house';
import Library from '@lucide/svelte/icons/library';
import Radio from '@lucide/svelte/icons/radio';
import Satellite from '@lucide/svelte/icons/satellite-dish';
import Search from '@lucide/svelte/icons/search';
import Trophy from '@lucide/svelte/icons/trophy';
import Tv from '@lucide/svelte/icons/tv';
import Ellipsis from '@lucide/svelte/icons/ellipsis';
import type { link } from './link.js';
import { SECTIONS, type MenuEntry } from './menu.js';

type Href = Parameters<typeof link>[0];

export interface NavItem {
	href: Href;
	label: string;
	icon: Component;
}

const HOME: NavItem = { href: '/', label: 'Home', icon: House };

/** What each menu entry opens. The server knows entries only kobapp has; those are not here. */
export const ENTRIES: Record<string, NavItem> = {
	discover: { href: '/discover', label: 'Discover', icon: Compass },
	movies: { href: '/movies', label: SECTIONS.movies, icon: Clapperboard },
	tv: { href: '/tv', label: SECTIONS.tv, icon: Tv },
	sports: { href: '/sports', label: SECTIONS.sports, icon: Trophy },
	livetv: { href: '/livetv', label: SECTIONS.livetv, icon: Radio },
	iptv: { href: '/livetv', label: SECTIONS.iptv, icon: Satellite },
	audiobooks: { href: '/audiobooks', label: SECTIONS.audiobooks, icon: Headphones },
	books: { href: '/books', label: SECTIONS.books, icon: BookOpen },
	watchlist: { href: '/watchlist', label: 'Watchlist', icon: Bookmark },
	calendar: { href: '/calendar', label: 'Calendar', icon: Calendar }
};

/** The menu as links, in order. IPTV lives inside the Live TV page, so the two make one link,
 *  where the first of them sits. */
export function menuNav(menu: MenuEntry[]): NavItem[] {
	const items: NavItem[] = [HOME];
	for (const { id, hidden } of menu) {
		const item = ENTRIES[id];
		if (hidden || !item || items.some((i) => i.href === item.href)) continue;
		items.push(id === 'iptv' ? ENTRIES.livetv : item);
	}
	return items;
}

const isExtra = (i: NavItem) => i.href === '/watchlist' || i.href === '/calendar';
const isSection = (i: NavItem) => i !== HOME && i !== ENTRIES.discover && !isExtra(i);

/** The links that are not sections, when they close the menu, as they do until someone moves them. */
export function splitTail(items: NavItem[]): [main: NavItem[], tail: NavItem[]] {
	const at = items.findLastIndex((i) => !isExtra(i)) + 1;
	return [items.slice(0, at), items.slice(at)];
}

/** Search is a layer over the page, so its tab opens that instead of going anywhere. */
export interface SearchTab {
	href: null;
	label: string;
	icon: Component;
}

/** Without Discover, its place goes to live television, else to the first section this person has.
 *  A kids profile gets neither Discover nor a section there. */
export function phoneTabs(menu: MenuEntry[], isKids: boolean): (NavItem | SearchTab)[] {
	const items = menuNav(menu);
	const sections = items.filter(isSection);
	const live = sections.find((i) => i.href === '/livetv');
	const section = live ? { ...live, label: 'Live' } : isKids ? undefined : sections[0];
	const second = (!isKids && items.find((i) => i === ENTRIES.discover)) || section;
	return [
		HOME,
		...(second ? [second] : []),
		{ href: null, label: 'Search', icon: Search },
		{ href: '/library', label: 'Library', icon: Library },
		{ href: '/more', label: 'More', icon: Ellipsis }
	];
}
