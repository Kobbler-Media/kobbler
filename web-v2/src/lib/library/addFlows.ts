import { errorText } from '@koblibs/ui';
import {
	createBook,
	createMovie,
	createTvShow,
	searchBooks,
	searchMovies,
	searchTvShows,
	type MetadataResult
} from '#lib/api/index.js';
import type { MovieSearchResult, TvSearchResult } from '#lib/api/types.js';
import { route } from '#lib/shell/link.js';

export type AddKind = 'movie' | 'tv' | 'book';

export type Candidate =
	| { kind: 'movie'; r: MovieSearchResult }
	| { kind: 'tv'; r: TvSearchResult }
	| { kind: 'book'; r: MetadataResult };

export function candidateKey(c: Candidate): string {
	return `${c.kind}:${c.r.provider}:${c.r.external_id ?? c.r.title}`;
}

export function candidateYear(c: Candidate): number | null {
	if (c.kind !== 'book') return c.r.year;
	const y = parseInt(c.r.publish_date?.slice(0, 4) ?? '', 10);
	return Number.isNaN(y) ? null : y;
}

export function candidateImage(c: Candidate): string | null {
	return c.kind === 'book' ? c.r.cover_url : c.r.poster_url;
}

export function candidateDetail(c: Candidate): string | null {
	if (c.kind === 'movie') return c.r.genres.slice(0, 2).join(', ') || null;
	if (c.kind === 'tv') return [c.r.network, c.r.status].filter(Boolean).join(' · ') || null;
	return c.r.authors.join(', ') || null;
}

/** Where the title already lives in the library, when it does. Book search carries no library match. */
export function candidateLibraryHref(c: Candidate): string | null {
	if (c.kind === 'book' || !c.r.library_id) return null;
	return c.kind === 'movie'
		? route('/movies/[id]', { id: c.r.library_id })
		: route('/tv/[id]', { id: c.r.library_id });
}

const ids = (
	o: Record<string, string | null | undefined> | null | undefined
): Record<string, string> =>
	Object.fromEntries(Object.entries(o ?? {}).filter((e): e is [string, string] => !!e[1]));

export function moviePayload(r: MovieSearchResult) {
	return {
		title: r.title,
		year: r.year,
		description: r.description,
		poster_url: r.poster_url,
		backdrop_url: r.backdrop_url,
		identifiers: ids(r.identifiers),
		genres: r.genres ?? [],
		rating: r.rating,
		rating_count: r.rating_count
	};
}

export function tvPayload(r: TvSearchResult) {
	return {
		title: r.title,
		year: r.year,
		description: r.description,
		poster_url: r.poster_url,
		backdrop_url: r.backdrop_url,
		identifiers: ids(r.identifiers),
		genres: r.genres ?? [],
		network: r.network
	};
}

/** Books land as wanted, like web v1's add flow: there is no file yet. */
export function bookPayload(r: MetadataResult) {
	return {
		title: r.title,
		authors: r.authors.map((name) => ({ name })),
		description: r.description,
		cover_url: r.cover_url,
		identifiers: ids(r.identifiers),
		series_name: r.series,
		series_index: r.series_index,
		rating: r.rating,
		rating_count: r.rating_count,
		want: true
	};
}

/** Creates the library row and resolves to its page. */
export async function addCandidate(c: Candidate): Promise<string> {
	switch (c.kind) {
		case 'movie':
			return route('/movies/[id]', { id: (await createMovie(moviePayload(c.r))).id });
		case 'tv':
			return route('/tv/[id]', { id: (await createTvShow(tvPayload(c.r))).id });
		case 'book':
			return route('/books/[id]', { id: (await createBook(bookPayload(c.r))).id });
	}
}

export interface ProviderSearch {
	results: Candidate[];
	/** Kinds whose provider search failed, with the reason. */
	errors: { kind: AddKind; message: string }[];
}

/** TV first, then movies, then books, as web v1 ordered them: exact show titles deserve the top slot. */
export async function searchProviders(
	q: string,
	kinds: AddKind[],
	opts: { year?: number; provider?: string } = {}
): Promise<ProviderSearch> {
	const run = async <K extends AddKind>(kind: K, fn: () => Promise<Candidate[]>) => {
		if (!kinds.includes(kind)) return { kind, results: [] as Candidate[] };
		try {
			return { kind, results: await fn() };
		} catch (e) {
			return { kind, results: [] as Candidate[], error: errorText(e, 'Search failed') };
		}
	};
	const parts = await Promise.all([
		run('tv', async () =>
			(await searchTvShows(q, { provider: opts.provider })).map((r) => ({ kind: 'tv' as const, r }))
		),
		run('movie', async () =>
			(await searchMovies(q, { year: opts.year, provider: opts.provider })).map((r) => ({
				kind: 'movie' as const,
				r
			}))
		),
		run('book', async () =>
			(await searchBooks(q, { provider: opts.provider })).map((r) => ({ kind: 'book' as const, r }))
		)
	]);
	return {
		results: parts.flatMap((p) => p.results),
		errors: parts.flatMap((p) =>
			'error' in p && p.error ? [{ kind: p.kind, message: p.error }] : []
		)
	};
}
