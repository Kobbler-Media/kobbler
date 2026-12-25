import { must } from '#lib/api/load.js';
import type { Tile } from '#lib/media/tile.js';
import { readState, viewKey, type ListSpec, type ListState } from './query.js';
import { PAGE, type PageRequest } from './endless.svelte.js';
import { placeBeforeReload, recall } from './memory.js';
import type { ListResponse } from './slice.js';
import type { Place } from './window.js';

export interface Genre {
	name: string;
	/** Left out when the server can't count within this view. */
	count?: number;
}

export function toGenres(buckets: { value: string; count: number }[]): Genre[] {
	return buckets
		.map((b) => ({ name: b.value, count: b.count }))
		.sort((a, b) => a.name.localeCompare(b.name));
}

/** Everything the shared library page needs to know about one kind of title. */
export interface Section<T extends { id: string }> {
	spec: ListSpec;
	fetch: (s: ListState, page: PageRequest) => Promise<ListResponse<T>>;
	tile: (item: T, s: ListState) => Tile;
	/** Whether the server can page around a title in this view, which letter jumps need too. */
	seeks: (s: ListState) => boolean;
	/** Present when the list can jump to a letter. */
	letters?: {
		available: (s: ListState) => Promise<string[]>;
		first: (s: ListState, letter: string) => Promise<{ id: string } | null>;
		of: (item: T) => string;
	};
	genres?: (s: ListState) => Promise<Genre[]>;
	/** Covers come in any shape and are shown whole. */
	covers?: boolean;
	/** Left out for the library's own titles, which only mark what is missing. */
	badge?: 'discover';
}

export interface ListData<T extends { id: string }> {
	state: ListState;
	key: string;
	/** Null when the list is still held from the last visit. */
	first: ListResponse<T> | null;
	/** Where a reloaded page was. */
	place?: Place;
	letters: Promise<string[]>;
	genres: Promise<Genre[]>;
}

/** Letters only make sense in title order, and a search is ordered by how well it matches. */
export function hasLetters<T extends { id: string }>(section: Section<T>, s: ListState): boolean {
	return !!section.letters && s.sort === 'title' && section.seeks(s);
}

/** The load for a library page. Only the first titles are waited for. */
export async function loadList<T extends { id: string }>(
	section: Section<T>,
	url: URL
): Promise<ListData<T>> {
	const { spec } = section;
	const state = readState(url.searchParams, spec);
	const key = viewKey(state, spec);
	const letters = hasLetters(section, state)
		? section.letters!.available(state).catch(() => [])
		: Promise.resolve([]);
	const genres = section.genres?.(state).catch(() => []) ?? Promise.resolve([]);
	const rest = { state, key, letters, genres };
	if (recall(key, spec.path)) return { ...rest, first: null };

	const place = placeBeforeReload(key);
	if (place && section.seeks(state)) {
		const around = await section
			.fetch(state, { limit: PAGE, around: place.id, around_before: PAGE / 2 })
			.catch(() => null);
		if (around) return { ...rest, place, first: around };
	}
	return { ...rest, first: await must(section.fetch(state, { limit: PAGE })) };
}
