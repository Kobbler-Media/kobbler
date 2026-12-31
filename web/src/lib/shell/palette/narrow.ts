import type { TitleNarrowing } from '#lib/api/search.js';
import { link } from '#lib/shell/link.js';
import type { Scope } from './scopes.js';

/** What a search for films and shows is held to besides its words. */
export interface Narrow {
	genre: string;
	score: string;
	/** `1990-1999`; either end can be left open. */
	years: string;
}

export const NO_NARROW: Narrow = { genre: '', score: '', years: '' };

export const SCORES = ['5', '6', '7', '8'].map((id) => ({ id, label: `Rated ${id}+` }));

export const YEARS = [
	{ id: '2020-', label: '2020s' },
	{ id: '2010-2019', label: '2010s' },
	{ id: '2000-2009', label: '2000s' },
	{ id: '1990-1999', label: '1990s' },
	{ id: '1980-1989', label: '1980s' },
	{ id: '-1979', label: 'Before 1980' }
];

const TITLE_SCOPES: Scope[] = ['all', 'movies', 'tv', 'find'];

/** Only films and shows have a score, and the lists behind the choices are closed to kids. */
export const canNarrow = (scope: Scope, isKids: boolean) => !isKids && TITLE_SCOPES.includes(scope);

export const isNarrowed = (n: Narrow) => !!(n.genre || n.score || n.years);

export function narrowParams(n: Narrow): TitleNarrowing {
	const [from, to] = n.years.split('-');
	return Object.fromEntries(
		Object.entries({ genre: n.genre, min_score: n.score, year_from: from, year_to: to }).filter(
			([, v]) => v
		)
	);
}

/** The Discover page under the same choices, for when there are no words to search for. */
export function discoverNarrowed(n: Narrow): string {
	const { year_from, year_to } = narrowParams(n);
	return link('/discover', {
		genre: n.genre,
		score: n.score,
		from: year_from && `${year_from}-01-01`,
		to: year_to && `${year_to}-12-31`
	});
}
