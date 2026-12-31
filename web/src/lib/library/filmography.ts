import type { PersonFilmographyCredit } from '#lib/api/types.js';
import { isActivelyWanted } from '#lib/media/status.js';
import type { Tile } from '#lib/media/tile.js';
import { route } from '#lib/shell/link.js';
import { joinMeta } from '#lib/media/format.js';

export interface Credit {
	key: string;
	provider_id: string;
	media_type: string;
	title: string;
	year?: number;
	poster_url?: string;
	in_library: boolean;
	library_id?: string;
	want_status?: string;
	dismissed: boolean;
	roles: string[];
	types: Set<string>;
}

export const creditKey = (c: { provider_id: string; media_type: string }) =>
	`${c.media_type}:${c.provider_id}`;

/** One entry per title: an actor who also directed shows once, with both roles. */
export function groupCredits(credits: PersonFilmographyCredit[]): Credit[] {
	const map = new Map<string, Credit>();
	for (const c of credits) {
		const key = creditKey(c);
		let g = map.get(key);
		if (!g) {
			g = {
				key,
				provider_id: c.provider_id,
				media_type: c.media_type,
				title: c.title,
				year: c.year,
				poster_url: c.poster_url,
				in_library: false,
				dismissed: c.dismissed,
				roles: [],
				types: new Set()
			};
			map.set(key, g);
		}
		if (c.in_library) g.in_library = true;
		if (c.library_id) g.library_id = c.library_id;
		if (isActivelyWanted(c.want_status)) g.want_status = c.want_status;
		g.types.add(c.credit_type);
		const role =
			c.credit_type === 'cast' ? c.character || 'Acting' : c.job || c.department || 'Crew';
		if (!g.roles.includes(role)) g.roles.push(role);
	}
	return [...map.values()];
}

export interface FilmFilter {
	type: 'all' | 'cast' | 'crew';
	media: 'all' | 'movie' | 'tv';
}

const newestFirst = (a: Credit, b: Credit) => (b.year ?? 0) - (a.year ?? 0);

export function splitCredits(all: Credit[], f: FilmFilter) {
	const shown = all
		.filter((c) => f.type === 'all' || c.types.has(f.type))
		.filter((c) => f.media === 'all' || c.media_type === f.media)
		.sort(newestFirst);
	return {
		inLibrary: shown.filter((c) => c.in_library && !c.dismissed),
		missing: shown.filter((c) => !c.in_library && !c.dismissed),
		hidden: shown.filter((c) => c.dismissed)
	};
}

export const isWanted = (c: Credit) => isActivelyWanted(c.want_status);

/** Cast credits worth wanting in one go: not owned, not hidden, not already wanted. */
export function wantable(all: Credit[]): Credit[] {
	return all.filter((c) => c.types.has('cast') && !c.in_library && !c.dismissed && !isWanted(c));
}

export function creditHref(c: Credit): string {
	if (c.library_id) {
		if (c.media_type === 'movie') return route('/movies/[id]', { id: c.library_id });
		if (c.media_type === 'tv') return route('/tv/[id]', { id: c.library_id });
	}
	// Filmography comes from TMDB, so its provider ids are TMDB ids.
	return route('/discover/[mediaType]/[provider]/[providerId]', {
		mediaType: c.media_type,
		provider: 'tmdb',
		providerId: c.provider_id
	});
}

export function creditTile(c: Credit): Tile {
	return {
		key: c.key,
		href: creditHref(c),
		title: c.title,
		meta: joinMeta(c.year, c.roles.slice(0, 2).join(', ')),
		poster: c.poster_url,
		status: c.in_library ? 'library' : isWanted(c) ? 'wanted' : undefined
	};
}

/** Marks a credit wanted locally after the API accepted it, without refetching TMDB. */
export function markWanted(
	credits: PersonFilmographyCredit[],
	key: string
): PersonFilmographyCredit[] {
	return credits.map((c) => (creditKey(c) === key ? { ...c, want_status: 'wanted' } : c));
}

export function markDismissed(
	credits: PersonFilmographyCredit[],
	key: string,
	dismissed: boolean
): PersonFilmographyCredit[] {
	return credits.map((c) => (creditKey(c) === key ? { ...c, dismissed } : c));
}

export function lifeDates(birth?: string | null, death?: string | null): string | null {
	const fmt = (d: string) =>
		new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
	if (birth && death) return `${fmt(birth)} to ${fmt(death)}`;
	if (birth) return `Born ${fmt(birth)}`;
	if (death) return `Died ${fmt(death)}`;
	return null;
}
