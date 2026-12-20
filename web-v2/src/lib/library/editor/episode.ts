import type { ProviderEpisode } from '#lib/api/index.js';
import { day } from '#lib/media/fields.js';
import { providerIdFor } from './video.js';
import type { Values } from './sources.js';

export interface EpisodePlace {
	season: number;
	episode: number;
}

/** Where providers file this episode, or null for one numbered in a way they can't know. */
export function episodePlace(
	season: { season_identifier: string; is_special: boolean },
	episode: { episode_identifier: string }
): EpisodePlace | null {
	const s = season.is_special ? 0 : Number(season.season_identifier);
	const e = Number(episode.episode_identifier);
	return Number.isInteger(s) && Number.isInteger(e) ? { season: s, episode: e } : null;
}

export function episodeValues(e: ProviderEpisode): Values {
	return {
		title: e.title ?? '',
		air_date: day(e.air_date) ?? '',
		runtime: e.runtime?.toString() ?? '',
		description: e.description ?? '',
		still: e.still_url ?? null
	};
}

export interface EpisodeSourceApi {
	season: (provider: string, showId: string, season: number) => Promise<ProviderEpisode[]>;
	search: (
		provider: string,
		title: string
	) => Promise<{ external_id: string; year: number | null }[]>;
}

export interface FoundEpisode {
	provider: string;
	/** The show at that provider, for looking through its other episodes. */
	showId: string;
	/** Found by searching the show's title rather than by an id it already stores. */
	byTitle: boolean;
	episode: ProviderEpisode;
}

async function showIdAt(
	provider: string,
	show: { title: string; year: number | null; identifiers: Record<string, unknown> },
	api: EpisodeSourceApi
): Promise<{ id: string; byTitle: boolean } | null> {
	const own = providerIdFor(provider, show.identifiers);
	if (own) return { id: own, byTitle: false };
	const hits = await api.search(provider, show.title);
	const hit = hits.find((h) => !show.year || !h.year || h.year === show.year);
	return hit ? { id: hit.external_id, byTitle: true } : null;
}

export async function findEpisodeSources(
	show: { title: string; year: number | null; identifiers: Record<string, unknown> },
	place: EpisodePlace,
	providers: string[],
	api: EpisodeSourceApi
): Promise<{ found: FoundEpisode[]; failed: string[]; missing: string[] }> {
	const failed: string[] = [];
	const missing: string[] = [];
	const found = await Promise.all(
		providers.map(async (provider): Promise<FoundEpisode[]> => {
			try {
				const at = await showIdAt(provider, show, api);
				const episodes = at ? await api.season(provider, at.id, place.season) : [];
				const episode = episodes.find((e) => e.episode_number === place.episode);
				if (at && episode) return [{ provider, showId: at.id, byTitle: at.byTitle, episode }];
				missing.push(provider);
			} catch {
				failed.push(provider);
			}
			return [];
		})
	);
	return { found: found.flat(), failed, missing };
}

/** What someone typed to find another episode: "S2 E5" or "2x5" names a place, the rest is a title. */
export function episodeQuery(q: string, here: number): { season: number; text: string } {
	const at = /^\s*(?:s\s*(\d+)(?:\s*e\s*(\d+))?|(\d+)x(\d+))\s*$/i.exec(q);
	if (!at) return { season: here, text: q.trim().toLowerCase() };
	const episode = at[2] ?? at[4];
	return { season: Number(at[1] ?? at[3]), text: episode ? `#${Number(episode)}` : '' };
}

export function matchesQuery(e: ProviderEpisode, text: string): boolean {
	if (text.startsWith('#')) return e.episode_number === Number(text.slice(1));
	return !text || (e.title ?? '').toLowerCase().includes(text);
}
