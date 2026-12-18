import type { TvEpisode, TvSeason, TvShow } from '#lib/api/types.js';
import type { UnwantResult } from '#lib/api/tv.js';
import type { Tile } from '#lib/media/tile.js';
import { joinMeta } from '#lib/media/format.js';
import { isActivelyWanted } from '#lib/media/status.js';

export const AUTO_WANT = [
	{ value: 'all', label: 'All events' },
	{ value: 'new_only', label: 'New events' },
	{ value: 'fill_gaps', label: 'Gaps only' },
	{ value: 'none', label: 'Nothing' }
];
export const SEASON_AUTO_WANT = [{ value: 'inherit', label: 'Same as league' }, ...AUTO_WANT];

export function seasonLabel(s: Pick<TvSeason, 'title' | 'season_sort_order'>): string {
	return s.title?.trim() || `Season ${s.season_sort_order}`;
}

export function eventLabel(e: Pick<TvEpisode, 'title' | 'episode_sort_order'>): string {
	return e.title?.trim() || `Event ${e.episode_sort_order}`;
}

export function leagueTile(l: TvShow, href: string): Tile {
	const count = l.event_count ?? l.total_episode_count;
	return {
		key: l.id,
		href,
		title: l.title,
		poster: l.poster_url,
		backdrop: l.backdrop_url,
		logo: l.logo_url,
		meta: joinMeta(l.network, count ? `${count} events` : null),
		status:
			(l.in_library_event_count ?? 0) > 0
				? 'library'
				: (l.wanted_event_count ?? 0) > 0
					? 'wanted'
					: undefined
	};
}

export function seasonTile(s: TvSeason, league: TvShow, href: string): Tile {
	const total = s.actual_episode_count ?? s.episode_count ?? 0;
	const have = s.in_library_event_count ?? 0;
	return {
		key: s.id,
		href,
		title: seasonLabel(s),
		poster: s.poster_url ?? league.poster_url,
		meta: total ? `${have} of ${total} events` : 'No events yet',
		status: have > 0 ? 'library' : (s.wanted_event_count ?? 0) > 0 ? 'wanted' : undefined
	};
}

export function anyWanted(events: Pick<TvEpisode, 'is_in_library' | 'want_status'>[]): boolean {
	return events.some((e) => !e.is_in_library && isActivelyWanted(e.want_status));
}

export function unwantMessage(r: UnwantResult, scope: 'league' | 'season'): string {
	const n = r.unwanted_count;
	const base = n
		? `Removed ${n} event${n === 1 ? '' : 's'} from Wanted`
		: 'Nothing in this ' + scope + ' was wanted';
	return r.auto_want_disabled
		? `${base}. Automatic wanting is off for this ${scope} so they stay removed.`
		: base;
}

/** Location aliases are stored as a map; the editor shows one "From=To" per line. */
export function aliasesText(meta: Record<string, unknown> | null | undefined): string {
	const a = meta?.location_aliases;
	if (!a || typeof a !== 'object') return '';
	return Object.entries(a as Record<string, string>)
		.map(([k, v]) => `${k}=${v}`)
		.join('\n');
}

export function parseAliases(text: string): Record<string, string> | null {
	const out: Record<string, string> = {};
	for (const line of text.split('\n')) {
		const t = line.trim();
		const eq = t.indexOf('=');
		if (eq > 0 && t.slice(eq + 1).trim()) out[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
	}
	return Object.keys(out).length ? out : null;
}

/** Merges the search settings into the league's sport_metadata without dropping other keys. */
export function withSearchSettings(
	meta: Record<string, unknown> | null | undefined,
	searchTitle: string,
	aliases: string
): Record<string, unknown> {
	return {
		...(meta ?? {}),
		search_title: searchTitle.trim() || null,
		location_aliases: parseAliases(aliases)
	};
}

export function sortedEvents<T extends Pick<TvEpisode, 'episode_sort_order'>>(events: T[]): T[] {
	return [...events].sort((a, b) => a.episode_sort_order - b.episode_sort_order);
}

/** The first event in the library not yet watched, else the first one in the library. */
export function nextToPlay<
	T extends Pick<TvEpisode, 'is_in_library' | 'watched' | 'episode_sort_order'>
>(events: T[]): T | undefined {
	const have = sortedEvents(events).filter((e) => e.is_in_library);
	return have.find((e) => !e.watched) ?? have[0];
}

/** Events grouped by air date in event order; undated events go last. */
export function byAirDate<T extends Pick<TvEpisode, 'air_date' | 'episode_sort_order'>>(
	events: T[]
): { label: string; items: T[] }[] {
	const groups = new Map<string, T[]>();
	for (const e of sortedEvents(events)) {
		const key = e.air_date ?? '';
		groups.set(key, [...(groups.get(key) ?? []), e]);
	}
	return [...groups.entries()]
		.sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
		.map(([key, items]) => ({
			label: key
				? new Date(`${key}T12:00:00`).toLocaleDateString('en-GB', {
						weekday: 'short',
						day: 'numeric',
						month: 'short',
						year: 'numeric'
					})
				: 'Date to be announced',
			items
		}));
}
