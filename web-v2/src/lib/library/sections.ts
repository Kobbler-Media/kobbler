import BookOpen from '@lucide/svelte/icons/book-open';
import Clapperboard from '@lucide/svelte/icons/clapperboard';
import Headphones from '@lucide/svelte/icons/headphones';
import Layers from '@lucide/svelte/icons/layers';
import LibraryBig from '@lucide/svelte/icons/library-big';
import PenLine from '@lucide/svelte/icons/pen-line';
import Trophy from '@lucide/svelte/icons/trophy';
import Tv from '@lucide/svelte/icons/tv';
import Users from '@lucide/svelte/icons/users';
import type { Component } from 'svelte';
import type { LibraryStats } from '#lib/api/types.js';
import { link, type StaticRoute } from '#lib/shell/link.js';
import { inMenu, pageNeeds, type MenuEntry, shownIds } from '#lib/shell/menu.js';

type Count = {
	[K in keyof LibraryStats]: LibraryStats[K] extends number ? K : never;
}[keyof LibraryStats];

const SECTIONS: { href: StaticRoute; label: string; icon: Component; count: Count }[] = [
	{ href: '/movies', label: 'Movies', icon: Clapperboard, count: 'movies_count' },
	{ href: '/tv', label: 'TV shows', icon: Tv, count: 'tv_shows_count' },
	{ href: '/books', label: 'Books', icon: BookOpen, count: 'books_count' },
	{ href: '/audiobooks', label: 'Audiobooks', icon: Headphones, count: 'audiobooks_count' },
	{ href: '/sports', label: 'Sports', icon: Trophy, count: 'sports_count' },
	{ href: '/people', label: 'People', icon: Users, count: 'people_count' },
	{ href: '/authors', label: 'Authors', icon: PenLine, count: 'authors_count' },
	{ href: '/series', label: 'Book series', icon: Layers, count: 'series_count' },
	{ href: '/shelves', label: 'Shelves', icon: LibraryBig, count: 'shelves_count' }
];

/** Everything in the library, as rows: the sections in this person's order, then the lists several
 *  share. Counts join when they have loaded. */
export function librarySections(stats: LibraryStats | null, menu: MenuEntry[]) {
	const on = shownIds(menu);
	const place = (href: string) => {
		const [only, shared] = pageNeeds(href) ?? [];
		return shared ? menu.length : menu.findIndex((e) => e.id === only);
	};
	const rows = SECTIONS.filter((s) => inMenu(s.href, on));
	return rows
		.sort((a, b) => place(a.href) - place(b.href))
		.map((s) => ({
			href: link(s.href),
			label: s.label,
			icon: s.icon,
			note: stats ? stats[s.count].toLocaleString('en-GB') : null
		}));
}
