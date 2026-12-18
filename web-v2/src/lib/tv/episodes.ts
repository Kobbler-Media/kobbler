import type { ContinueEpisode, TvEpisode, TvSeason } from '#lib/api/types.js';
import { formatLeft } from '#lib/media/format.js';

type SeasonLike = Pick<TvSeason, 'is_special' | 'season_identifier' | 'title'>;

export function seasonLabel(s: SeasonLike): string {
	return s.is_special ? 'Specials' : `Season ${s.season_identifier}`;
}

/** A provider title worth showing beside the label ("The Final Chapter"), not "Season 2" again. */
export function seasonSubtitle(s: SeasonLike): string | undefined {
	const t = s.title?.trim();
	if (!t || /^(season|series)\s*\d+$/i.test(t) || /^specials?$/i.test(t)) return undefined;
	return t;
}

export function episodeCode(season: SeasonLike, ep: Pick<TvEpisode, 'episode_identifier'>): string {
	return season.is_special
		? `Special ${ep.episode_identifier}`
		: `S${season.season_identifier} E${ep.episode_identifier}`;
}

export function episodeName(ep: Pick<TvEpisode, 'title' | 'episode_identifier'>): string {
	return ep.title?.trim() || `Episode ${ep.episode_identifier}`;
}

/** Numbered seasons in order, specials last (as kobapp lists them). */
export function sortedSeasons<S extends Pick<TvSeason, 'is_special' | 'season_sort_order'>>(
	seasons: S[] | undefined
): S[] {
	return [...(seasons ?? [])].sort(
		(a, b) =>
			Number(a.is_special) - Number(b.is_special) || a.season_sort_order - b.season_sort_order
	);
}

type ShowLike = { seasons?: TvSeason[]; continue_episode?: ContinueEpisode | null };

function locate(show: ShowLike, episodeId: string | undefined) {
	if (!episodeId) return null;
	for (const season of show.seasons ?? []) {
		const episode = season.episodes?.find((e) => e.id === episodeId);
		if (episode) return { season, episode };
	}
	return null;
}

/** The season the Episodes tab opens on: the asked-for one, else where you are up to, else the first real season. */
export function pickSeason(show: ShowLike, requested?: string | null): string | undefined {
	const seasons = sortedSeasons(show.seasons);
	if (requested && seasons.some((s) => s.id === requested)) return requested;
	const here = locate(show, show.continue_episode?.episode_id);
	if (here) return here.season.id;
	return (seasons.find((s) => !s.is_special && s.episodes?.length) ?? seasons[0])?.id;
}

export interface NextUp {
	season: TvSeason;
	episode: TvEpisode;
	/** Where to start; 0 plays from the top. */
	position: number;
	label: string;
	progress: number | null;
}

const RESUME_MIN_S = 60;

/** The hero's primary action: resume the server's continue-episode when it's on disk, else
 *  the first unwatched episode on disk after it, else the first episode on disk. */
export function nextUp(show: ShowLike): NextUp | null {
	const ordered = sortedSeasons(show.seasons).flatMap((season) =>
		[...(season.episodes ?? [])]
			.sort((a, b) => a.episode_sort_order - b.episode_sort_order)
			.map((episode) => ({ season, episode }))
	);
	const onDisk = ordered.filter((x) => x.episode.is_in_library);
	if (!onDisk.length) return null;

	const cont = show.continue_episode;
	const at = cont ? ordered.findIndex((x) => x.episode.id === cont.episode_id) : -1;
	if (at >= 0 && ordered[at].episode.is_in_library) {
		const { season, episode } = ordered[at];
		const pos = cont!.position_seconds ?? 0;
		const total = (episode.runtime ?? 0) * 60;
		if (pos > RESUME_MIN_S) {
			return {
				season,
				episode,
				position: pos,
				label: `Resume ${episodeCode(season, episode)}${total > pos ? ` · ${formatLeft(total - pos)}` : ''}`,
				progress: total > pos ? (pos / total) * 100 : null
			};
		}
		return {
			season,
			episode,
			position: 0,
			label: `Play ${episodeCode(season, episode)}`,
			progress: null
		};
	}
	const after = ordered
		.slice(Math.max(0, at))
		.find((x) => x.episode.is_in_library && !x.episode.watched);
	const pick = after ?? onDisk.find((x) => !x.episode.watched) ?? onDisk[0];
	return {
		season: pick.season,
		episode: pick.episode,
		position: 0,
		label: `Play ${episodeCode(pick.season, pick.episode)}`,
		progress: null
	};
}

/** Bar under a part-watched episode, 0–100; nothing once watched or barely started. */
export function episodeProgress(
	ep: Pick<TvEpisode, 'watched' | 'watch_position_seconds' | 'runtime'>
): number | null {
	const pos = ep.watch_position_seconds ?? 0;
	const total = (ep.runtime ?? 0) * 60;
	if (ep.watched || pos < RESUME_MIN_S || !total) return null;
	return Math.min(100, (pos / total) * 100);
}

function dayStart(d: Date): number {
	return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** air_date is a calendar day; read it as local midnight, not UTC. */
function airDay(iso: string): Date {
	const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
	return new Date(y, m - 1, d);
}

export function isUnaired(ep: Pick<TvEpisode, 'air_date'>, now = new Date()): boolean {
	return !!ep.air_date && dayStart(airDay(ep.air_date)) > dayStart(now);
}

/** "Airs 12 Jan" for upcoming episodes, "12 Mar 2016" for aired ones. */
export function airLabel(ep: Pick<TvEpisode, 'air_date'>, now = new Date()): string | undefined {
	if (!ep.air_date) return undefined;
	const d = airDay(ep.air_date);
	if (isUnaired(ep, now)) {
		const sameYear = d.getFullYear() === now.getFullYear();
		return `Airs ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })}`;
	}
	return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function seasonCounts(season: Pick<TvSeason, 'episodes'>): {
	total: number;
	onDisk: number;
	watched: number;
} {
	const eps = season.episodes ?? [];
	return {
		total: eps.length,
		onDisk: eps.filter((e) => e.is_in_library).length,
		watched: eps.filter((e) => e.watched).length
	};
}

/** "8 episodes · 3 on disk"; nothing about disk when all or none are there. */
export function seasonSummary(season: Pick<TvSeason, 'episodes'>): string {
	const { total, onDisk } = seasonCounts(season);
	const eps = `${total} episode${total === 1 ? '' : 's'}`;
	return onDisk && onDisk < total ? `${eps} · ${onDisk} on disk` : eps;
}

export function unwantMessage(
	r: { unwanted_count: number; auto_want_disabled: boolean },
	scope: 'show' | 'season'
): string {
	const n = r.unwanted_count;
	const base = n ? `Removed ${n} episode${n === 1 ? '' : 's'} from Wanted` : 'Nothing was wanted';
	return r.auto_want_disabled
		? `${base}. Auto-want for this ${scope} is now off, so they stay unwanted.`
		: base;
}

export const AUTO_WANT = [
	{ id: 'all', label: 'All episodes', help: 'Every episode without a file, now and as they air' },
	{ id: 'new_only', label: 'New episodes', help: 'Only episodes around their air date' },
	{ id: 'fill_gaps', label: 'Gaps only', help: 'Missing episodes between the ones you have' },
	{ id: 'none', label: 'Nothing', help: 'Keep what you have and ask for nothing more' }
] as const;

export const SEASON_AUTO_WANT = [
	{ id: 'inherit', label: 'Same as show', help: '' },
	...AUTO_WANT
] as const;
