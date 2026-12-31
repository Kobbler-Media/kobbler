import type { DiscoverListFilters } from '#lib/api/discover.js';
import type { Shown } from '#lib/shell/menu.js';
import { listHref } from './discover.js';

/** A genre, network or studio, and the list of what is in it. */
export interface BrowseTile {
	kind: 'Genre' | 'Network' | 'Studio';
	name: string;
	href: string;
	image?: string;
}

export interface BrowseTiles {
	genres: BrowseTile[];
	networks: BrowseTile[];
	studios: BrowseTile[];
}

/** Whether films, shows or whichever of them the menu has come in this genre. */
export function hasGenre(
	f: Pick<DiscoverListFilters, 'genre_kinds'>,
	genre: string,
	on: Shown,
	kind: string
): boolean {
	const kinds = f.genre_kinds?.[genre];
	if (!kinds) return true;
	return kinds.some((k) => (kind === 'all' ? on.has(k === 'tv' ? 'tv' : 'movies') : k === kind));
}

/** Networks only have shows and studios only films, so each needs its section on, and is left out
 *  when `kind` is the other one. */
export function browseTiles(
	f: DiscoverListFilters,
	on: Shown,
	kind: 'all' | 'movie' | 'tv' = 'all'
): BrowseTiles {
	const type = kind === 'all' ? {} : { type: kind };
	return {
		genres: f.genres
			.filter((name) => hasGenre(f, name, on, kind))
			.map((name) => ({
				kind: 'Genre',
				name,
				href: listHref({ list: 'popular', params: { ...type, genre: name } }),
				image: f.genre_art?.[name]
			})),
		networks: (on.has('tv') && kind !== 'movie' ? f.networks : []).map(({ id, name }) => ({
			kind: 'Network',
			name,
			href: listHref({ list: 'popular', params: { type: 'tv', network: String(id) } })
		})),
		studios: (on.has('movies') && kind !== 'tv' ? f.studios : []).map(({ id, name }) => ({
			kind: 'Studio',
			name,
			href: listHref({ list: 'popular', params: { type: 'movie', studio: String(id) } })
		}))
	};
}
