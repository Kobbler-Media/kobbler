import type { GuideItem } from './bundle.js';

export const KINDS = [
	{ id: '', label: 'Everything' },
	{ id: 'movies', label: 'Movies' },
	{ id: 'comedy', label: 'Comedy' },
	{ id: 'drama', label: 'Drama' },
	{ id: 'news', label: 'News' },
	{ id: 'sports', label: 'Sports' }
] as const;
export type Kind = (typeof KINDS)[number]['id'];

const GENRE: Record<Exclude<Kind, ''>, RegExp> = {
	movies: /\b(movies?|films?)\b/i,
	comedy: /\bcomedy\b/i,
	drama: /\bdrama\b/i,
	news: /\bnews\b/i,
	sports: /\bsports?\b/i
};

export function readKind(asked: string | null): Kind {
	return KINDS.find((k) => k.id === asked)?.id ?? '';
}

export function isKind(item: GuideItem, kind: Kind): boolean {
	return !kind || item.shows.some((s) => s.genres.some((g) => GENRE[kind].test(g)));
}
