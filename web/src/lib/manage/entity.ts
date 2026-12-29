import { appLink } from '#lib/media/links.js';

const V1: Record<string, (id: string) => string> = {
	book: (id) => `/library/books/${id}`,
	audiobook: (id) => `/library/books/${id}`,
	author: (id) => `/authors/${id}`,
	series: (id) => `/series/${id}`,
	movie: (id) => `/movies/${id}`,
	show: (id) => `/tv/${id}`,
	tv_show: (id) => `/tv/${id}`,
	tv: (id) => `/tv/${id}`,
	season: (id) => `/tv/seasons/${id}`,
	tv_season: (id) => `/tv/seasons/${id}`,
	sport_season: (id) => `/sports/seasons/${id}`,
	episode: (id) => `/tv/episodes/${id}`,
	tv_episode: (id) => `/tv/episodes/${id}`,
	person: (id) => `/people/${id}`
};

/** The v2 page for an entity the API names by type and id, or null when there is none. */
export function entityHref(
	type: string | null | undefined,
	id: string | null | undefined
): string | null {
	if (!type || !id) return null;
	const v1 = V1[type];
	return v1 ? appLink(v1(id)) : null;
}

const LABELS: Record<string, string> = {
	book: 'Book',
	audiobook: 'Audiobook',
	author: 'Author',
	series: 'Series',
	movie: 'Movie',
	show: 'TV show',
	tv_show: 'TV show',
	season: 'Season',
	tv_season: 'Season',
	episode: 'Episode',
	tv_episode: 'Episode',
	person: 'Person',
	device: 'Device',
	media_root: 'Library folder'
};

export function entityLabel(type: string): string {
	return LABELS[type] ?? type.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}
