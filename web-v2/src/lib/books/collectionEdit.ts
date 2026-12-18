import type { AuthorMetadataSearchResult } from '#lib/api/index.js';
import type { SeriesSearchResult } from '#lib/api/types.js';
import { drop, int, text } from '#lib/media/fields.js';
import { joinMeta } from '#lib/media/format.js';
import { plural, type Kind } from './collection.js';

export interface CollectionEntity {
	id: string;
	name: string;
	image_url?: string | null;
	bio?: string | null;
	description?: string | null;
	total_book_count?: number | null;
}

export interface CollectionForm {
	name: string;
	/** Author bio or series description. */
	about: string;
	image: string;
	/** Series only: how many books the series has in all. */
	total: string;
}

export function collectionForm(kind: Kind, e: CollectionEntity): CollectionForm {
	return {
		name: e.name,
		about: (kind === 'author' ? e.bio : e.description) ?? '',
		image: e.image_url ?? '',
		total: kind === 'series' ? (e.total_book_count?.toString() ?? '') : ''
	};
}

/** The PUT body for what changed, or null when nothing did or the form can't be saved.
 *  The API keeps stored values for missing fields and can't clear them, so blanks are left out. */
export function collectionPatch(kind: Kind, f: CollectionForm, e: CollectionEntity) {
	const name = text(f.name);
	if (!name) return null;
	const changed = (v: string, was: string | null | undefined) => {
		const t = text(v);
		return t && t !== (was ?? '') ? t : undefined;
	};
	let total: number | undefined;
	if (kind === 'series' && text(f.total)) {
		total = int(f.total);
		if (total === undefined || total < 0) return null;
		if (total === e.total_book_count) total = undefined;
	}
	const out = drop({
		name: name !== e.name ? name : undefined,
		[kind === 'author' ? 'bio' : 'description']: changed(
			f.about,
			kind === 'author' ? e.bio : e.description
		),
		image_url: changed(f.image, e.image_url),
		total_book_count: total
	});
	return Object.keys(out).length ? out : null;
}

export type Hit =
	| {
			kind: 'author';
			key: string;
			name: string;
			image: string | null;
			detail: string;
			r: AuthorMetadataSearchResult;
	  }
	| {
			kind: 'series';
			key: string;
			name: string;
			image: string | null;
			detail: string;
			r: SeriesSearchResult & { external_id: string };
	  };

export function toHits(
	kind: Kind,
	results: (AuthorMetadataSearchResult | SeriesSearchResult)[]
): Hit[] {
	if (kind === 'author')
		return (results as AuthorMetadataSearchResult[]).map((r) => ({
			kind,
			key: `${r.provider}:${r.external_id}`,
			name: r.name,
			image: r.image_url,
			detail: joinMeta(r.book_count != null ? plural(r.book_count, 'book') : null),
			r
		}));
	return (results as SeriesSearchResult[])
		.filter((r): r is SeriesSearchResult & { external_id: string } => !!r.external_id)
		.map((r) => ({
			kind: 'series' as const,
			key: `${r.provider}:${r.external_id}`,
			name: r.name,
			image: r.image_url,
			detail: joinMeta(
				r.authors.slice(0, 2).join(', '),
				r.book_count != null ? plural(r.book_count, 'book') : null
			),
			r
		}));
}

/** Body for apply-metadata: links the provider entry and fills in what it knows. */
export function matchFromHit(h: Hit) {
	const base = {
		provider: h.r.provider,
		provider_id: h.r.external_id,
		provider_slug: h.r.slug,
		image_url: h.r.image_url
	};
	return h.kind === 'author'
		? base
		: { ...base, description: h.r.description, total_book_count: h.r.book_count };
}

export function createFromHit(h: Hit, autoWantMode: string) {
	const identifiers: Record<string, string> = { [h.r.provider]: h.r.external_id };
	if (h.r.slug) identifiers[`${h.r.provider}_slug`] = h.r.slug;
	return drop({
		name: h.name,
		identifiers,
		image_url: h.r.image_url ?? undefined,
		description: h.kind === 'series' ? (h.r.description ?? undefined) : undefined,
		total_book_count: h.kind === 'series' ? (h.r.book_count ?? undefined) : undefined,
		auto_want_mode: autoWantMode
	});
}
