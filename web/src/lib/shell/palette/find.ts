import type { SectionId, Shown } from '#lib/shell/menu.js';
import { searchBooks, searchMovies, searchTvShows, type MetadataResult } from '#lib/api/index.js';
import type { TitleNarrowing } from '#lib/api/search.js';
import type { MovieSearchResult, TvSearchResult } from '#lib/api/types.js';
import { discoverHref } from '#lib/media/discover.js';
import { joinMeta } from '#lib/media/format.js';
import { errorText } from '@koblibs/ui';
import { ownStatus, titleMatches, type ResultItem, type ResultSection } from './results.js';

/** Searching the metadata providers (TMDB, Hardcover and so on) for titles the library may not have. */
export type FindKind = 'movie' | 'tv' | 'book';
export const FIND_KINDS: { id: FindKind; label: string }[] = [
	{ id: 'movie', label: 'Movies' },
	{ id: 'tv', label: 'TV shows' },
	{ id: 'book', label: 'Books' }
];

export const findKinds = (on: Shown) =>
	FIND_KINDS.filter((k) => FIND_NEEDS[k.id].some((id) => on.has(id)));

const FIND_NEEDS: Record<FindKind, SectionId[]> = {
	movie: ['movies'],
	tv: ['tv'],
	book: ['books', 'audiobooks']
};

const KIND = { movie: 'Movie', tv: 'TV series', book: 'Book' } as const;

const same = (a: string, b: string) => titleMatches(a, b) && titleMatches(b, a);

interface Row {
	year: number | null;
	item: ResultItem;
}

function row(
	kind: FindKind,
	r: MovieSearchResult | TvSearchResult | MetadataResult,
	detail: string | null,
	year: number | null,
	thumb: string | null
): Row | null {
	if (!r.external_id) return null;
	const status = ownStatus(r.is_in_library, r.want_status);
	const item: ResultItem = {
		key: `find:${kind}:${r.provider}:${r.external_id}`,
		kind: KIND[kind],
		title: r.title,
		detail: joinMeta(year, detail),
		thumb,
		href: discoverHref({
			media_type: kind,
			provider: r.provider,
			provider_id: r.external_id,
			library_id: r.library_id
		}),
		status,
		want: status
			? undefined
			: { kind, provider: r.provider, id: r.external_id, libraryId: r.library_id }
	};
	return { year, item };
}

/** Providers overlap, so one title is one row: the first provider to name it wins, unless a later one is ours. */
function fold(rows: (Row | null)[]): ResultItem[] {
	const out: Row[] = [];
	for (const r of rows) {
		if (!r) continue;
		const at = out.findIndex((o) => o.year === r.year && same(o.item.title, r.item.title));
		if (at < 0) out.push(r);
		else if (r.item.status && !out[at].item.status) out[at] = r;
	}
	return out.map((r) => r.item);
}

export interface Found {
	groups: { kind: FindKind; items: ResultItem[] }[];
	/** Kinds whose providers failed, with the reason. */
	errors: { kind: FindKind; message: string }[];
}

export async function findTitles(
	q: string,
	kinds: FindKind[],
	provider?: string,
	narrow: TitleNarrowing = {}
): Promise<Found> {
	const options = { provider, ...narrow };
	const run: Record<FindKind, () => Promise<(Row | null)[]>> = {
		movie: async () =>
			(await searchMovies(q, options)).map((r) =>
				row('movie', r, r.genres.slice(0, 2).join(', '), r.year, r.poster_url)
			),
		tv: async () =>
			(await searchTvShows(q, options)).map((r) => row('tv', r, r.network, r.year, r.poster_url)),
		book: async () =>
			(await searchBooks(q, { provider })).map((r) =>
				row(
					'book',
					r,
					r.authors.join(', '),
					parseInt(r.publish_date ?? '', 10) || null,
					r.cover_url
				)
			)
	};
	const errors: Found['errors'] = [];
	const groups = await Promise.all(
		kinds.map(async (kind) => {
			try {
				return { kind, items: fold(await run[kind]()) };
			} catch (e) {
				errors.push({ kind, message: errorText(e, 'the search failed') });
				return { kind, items: [] };
			}
		})
	);
	return { groups: groups.filter((g) => g.items.length), errors };
}

/** Too little in the library to be what they meant, so it's worth asking the providers. */
export function wantsMore(sections: ResultSection[], q: string): boolean {
	const media = sections.filter((s) => ['movies', 'tv', 'books', 'audiobooks'].includes(s.scope));
	const hits = media.flatMap((s) => s.items).filter((i) => titleMatches(i.title, q));
	return hits.length < 3;
}

/** The short "Not in your library" list: every kind gets a turn, nothing already shown or owned. */
export function notInLibrary(f: Found, shown: string[], limit = 5): ResultItem[] {
	const seen = new Set(shown);
	const queues = f.groups.map((g) =>
		g.items.filter((i) => i.status !== 'library' && !seen.has(i.href))
	);
	const out: ResultItem[] = [];
	for (let n = 0; out.length < limit && queues.some((s) => s.length > n); n++)
		for (const list of queues) if (list[n]) out.push(list[n]);
	return out.slice(0, limit);
}
