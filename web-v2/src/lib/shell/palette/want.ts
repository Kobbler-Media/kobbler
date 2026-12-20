import { getDiscoverDetail, setTvShowAutoWant, wantBook, wantMovie } from '#lib/api/index.js';
import { libraryHref, parseDiscoverDetail, wantTitle } from '#lib/library/discoverDetail.js';
import type { ResultItem, Wantable } from './results.js';

const WANT = {
	movie: wantMovie,
	tv: (id: string) => setTvShowAutoWant(id, 'all'),
	book: wantBook
};

/** Adds a provider's title as wanted, as its own page would; resolves to its library page. */
export async function wantFound(w: Wantable): Promise<string> {
	if (w.libraryId) {
		await WANT[w.kind](w.libraryId);
		return libraryHref(w.kind, w.libraryId)!;
	}
	// A search hit is only a summary; the library row is made from the full record.
	const detail = await getDiscoverDetail(w.kind, w.provider, w.id);
	return wantTitle(w.kind, parseDiscoverDetail(detail));
}

export function asWanted(item: ResultItem, href: string): ResultItem {
	return { ...item, href, status: 'wanted', want: undefined };
}
