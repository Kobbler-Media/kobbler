import type { DiscoverListFilters } from '#lib/api/discover.js';
import type { Shown } from '#lib/shell/menu.js';
import { listHref } from './discover.js';

/** A genre, network or studio, and the list of what is in it. */
export interface BrowseTile {
	kind: 'Genre' | 'Network' | 'Studio';
	name: string;
	href: string;
}

export interface BrowseTiles {
	genres: BrowseTile[];
	networks: BrowseTile[];
	studios: BrowseTile[];
}

/** Networks only have shows and studios only films, so each needs its section on. */
export function browseTiles(f: DiscoverListFilters, on: Shown): BrowseTiles {
	return {
		genres: f.genres.map((name) => ({
			kind: 'Genre',
			name,
			href: listHref({ list: 'popular', params: { genre: name } })
		})),
		networks: (on.has('tv') ? f.networks : []).map(({ id, name }) => ({
			kind: 'Network',
			name,
			href: listHref({ list: 'popular', params: { type: 'tv', network: String(id) } })
		})),
		studios: (on.has('movies') ? f.studios : []).map(({ id, name }) => ({
			kind: 'Studio',
			name,
			href: listHref({ list: 'popular', params: { type: 'movie', studio: String(id) } })
		}))
	};
}
