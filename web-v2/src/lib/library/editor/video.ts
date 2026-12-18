import type { VideoTitleDetails } from '#lib/api/types.js';
import { day } from '#lib/media/fields.js';
import type { Values } from './sources.js';

export type VideoKind = 'movie' | 'tv';
export type ArtKey = 'poster' | 'backdrop' | 'logo';

export interface FoundVideo {
	details: VideoTitleDetails;
	/** Found by searching the title rather than by an id the title already stores. */
	byTitle: boolean;
}

const ID_FOR: Record<string, string> = {
	tmdb: 'tmdb_id',
	omdb: 'imdb_id',
	tvdb: 'tvdb_id',
	tvmaze: 'tvmaze_id'
};
const present = (v: unknown) => v !== null && v !== undefined && v !== '';
const str = (v: unknown) => (present(v) ? String(v) : '');

export function providerIdFor(
	provider: string,
	identifiers: Record<string, unknown>
): string | null {
	const v = identifiers[ID_FOR[provider] ?? `${provider}_id`];
	return present(v) ? String(v) : null;
}

/** A provider's record in the shape the edit form holds, art as provider URLs. */
export function videoValues(kind: VideoKind, d: VideoTitleDetails): Values {
	const common = {
		title: str(d.title),
		original_title: str(d.original_title),
		year: str(d.year),
		runtime: str(d.runtime),
		content_rating: str(d.content_rating),
		genres: d.genres ?? [],
		alternate_titles: d.alternate_titles ?? [],
		description: str(d.description),
		poster: d.poster_url ?? null,
		backdrop: d.backdrop_url ?? null,
		logo: d.logo_url ?? null
	};
	if (kind === 'movie') return { ...common, release_date: day(d.release_date) ?? '' };
	return { ...common, network: str(d.network), first_aired: day(d.first_aired) ?? '' };
}

/** Every image a provider offers for each slot, its chosen one first. */
export function videoImages(d: VideoTitleDetails): Record<ArtKey, string[]> {
	const out: Record<ArtKey, string[]> = { poster: [], backdrop: [], logo: [] };
	const add = (k: ArtKey, url: string | null | undefined) => {
		if (url && !out[k].includes(url)) out[k].push(url);
	};
	add('poster', d.poster_url);
	add('backdrop', d.backdrop_url);
	add('logo', d.logo_url);
	for (const img of d.images ?? [])
		if (img.image_type in out) add(img.image_type as ArtKey, img.url);
	return out;
}

/** The title's identifiers plus any a linked source adds, or null when nothing is new. */
export function linkedIdentifiers(
	current: Record<string, unknown>,
	linked: Pick<VideoTitleDetails, 'provider' | 'provider_id' | 'identifiers'>[]
): Record<string, unknown> | null {
	const next = { ...current };
	let added = false;
	for (const d of linked) {
		const own = ID_FOR[d.provider] ?? `${d.provider}_id`;
		if (present(d.provider_id) && String(next[own] ?? '') !== d.provider_id) {
			next[own] = d.provider_id;
			added = true;
		}
		for (const [k, v] of Object.entries(d.identifiers ?? {})) {
			if (k !== own && present(v) && !present(next[k])) {
				next[k] = String(v);
				added = true;
			}
		}
	}
	return added ? next : null;
}

export interface VideoSourceApi {
	get: (provider: string, id: string) => Promise<VideoTitleDetails>;
	search: (
		provider: string,
		title: string,
		year: number | null
	) => Promise<{ external_id: string; year: number | null }[]>;
}

export async function findVideoSources(
	title: { title: string; year: number | null; identifiers: Record<string, unknown> },
	providers: string[],
	api: VideoSourceApi
): Promise<{ found: FoundVideo[]; failed: string[]; missing: string[] }> {
	const failed: string[] = [];
	const missing: string[] = [];
	const found = await Promise.all(
		providers.map(async (provider): Promise<FoundVideo | null> => {
			try {
				const id = providerIdFor(provider, title.identifiers);
				if (id) return { details: await api.get(provider, id), byTitle: false };
				const hits = await api.search(provider, title.title, title.year);
				const hit = hits.find((h) => !title.year || !h.year || h.year === title.year);
				if (!hit) {
					missing.push(provider);
					return null;
				}
				return { details: await api.get(provider, hit.external_id), byTitle: true };
			} catch {
				failed.push(provider);
				return null;
			}
		})
	);
	return { found: found.filter((s): s is FoundVideo => !!s), failed, missing };
}
