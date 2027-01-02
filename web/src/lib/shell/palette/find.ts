import type { SectionId, Shown } from '#lib/shell/menu.js';
import { searchBooks, searchMovies, searchTvShows, type MetadataResult } from '#lib/api/index.js';
import type { TitleNarrowing } from '#lib/api/search.js';
import type { MovieSearchResult, TvSearchResult } from '#lib/api/types.js';
import { discoverHref } from '#lib/media/discover.js';
import { joinMeta } from '#lib/media/format.js';
import { errorText } from '@koblibs/ui';
import { ownStatus, titleMatches, type ResultItem } from './results.js';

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
		by: (kind === 'book' ? detail : year?.toString()) ?? undefined,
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

/** The kinds found, taking turns so each one's best comes early. */
export function takeTurns(groups: Found['groups']): ResultItem[] {
	const longest = Math.max(0, ...groups.map((g) => g.items.length));
	return Array.from({ length: longest }, (_, n) => groups.flatMap((g) => g.items[n] ?? [])).flat();
}
