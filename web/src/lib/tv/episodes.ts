import type { ContinueEpisode, TvEpisode, TvSeason } from '#lib/api/types.js';
import { formatLeft } from '#lib/media/format.js';
import { route } from '#lib/shell/link.js';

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

export interface EpisodePlace {
	season: TvSeason;
	episode: TvEpisode;
}

function inOrder(show: ShowLike): EpisodePlace[] {
	return sortedSeasons(show.seasons).flatMap((season) =>
		sortedEpisodes(season).map((episode) => ({ season, episode }))
	);
}

export function sortedEpisodes(season: Pick<TvSeason, 'episodes'>): TvEpisode[] {
	return [...(season.episodes ?? [])].sort((a, b) => a.episode_sort_order - b.episode_sort_order);
}

export function locate(show: ShowLike, episodeId: string | undefined): EpisodePlace | null {
	if (!episodeId) return null;
	for (const season of show.seasons ?? []) {
		const episode = season.episodes?.find((e) => e.id === episodeId);
		if (episode) return { season, episode };
	}
	return null;
}

/** The season a link asks for, by its number or the id older links carry. */
export function requestedSeason(
	seasons: TvSeason[],
	requested: string | null | undefined
): TvSeason | undefined {
	if (!requested) return undefined;
	return seasons.find((s) => s.season_identifier === requested || s.id === requested);
}

/** The season the Episodes tab opens on: the asked-for one, else the one you are up to. */
export function pickSeason(show: ShowLike, requested?: string | null): string | undefined {
	const seasons = sortedSeasons(show.seasons);
	const asked = requestedSeason(seasons, requested);
	if (asked) return asked.id;
	const here = locate(show, show.continue_episode?.episode_id) ?? nextUp(show);
	if (here) return here.season.id;
	return (seasons.find((s) => !s.is_special && s.episodes?.length) ?? seasons[0])?.id;
}

export interface NextUp extends EpisodePlace {
	/** Where to start; 0 plays from the top. */
	position: number;
	label: string;
	progress: number | null;
	href: string;
}

const RESUME_MIN_S = 60;

/** The hero's primary action: resume the server's continue-episode when it can play, else
 *  the first unwatched playable episode after it, else the first playable one. Without a file
 *  an episode plays from the debrid service when `streaming` is on. */
export function nextUp(show: ShowLike, streaming = false): NextUp | null {
	const ordered = inOrder(show);
	const canPlay = ({ episode }: { episode: TvEpisode }) =>
		episode.is_in_library || isStreamable(episode, streaming);
	const playable = ordered.filter(canPlay);
	if (!playable.length) return null;

	const cont = show.continue_episode;
	const at = cont ? ordered.findIndex((x) => x.episode.id === cont.episode_id) : -1;
	const resuming = at >= 0 && canPlay(ordered[at]);
	const place = resuming
		? ordered[at]
		: (ordered.slice(Math.max(0, at)).find((x) => canPlay(x) && !x.episode.watched) ??
			playable.find((x) => !x.episode.watched) ??
			playable[0]);
	const saved = resuming ? (cont!.position_seconds ?? 0) : 0;
	return resumeOrPlay(place, saved, episodeCode(place.season, place.episode));
}

/** Plays from where you left off, or from the top when you had barely started. */
export function resumeOrPlay(
	{ season, episode }: EpisodePlace,
	saved: number,
	name: string,
	kind: PlayKind = 'episode'
): NextUp {
	const position = saved > RESUME_MIN_S ? saved : 0;
	const total = (episode.runtime ?? 0) * 60;
	return {
		season,
		episode,
		position,
		label: !position
			? `${episode.is_in_library ? 'Play' : 'Stream'} ${name}`
			: `Resume ${name}${total > position ? ` · ${formatLeft(total - position)}` : ''}`,
		progress: position && total > position ? (position / total) * 100 : null,
		href: episodePlayHref(episode, position ? undefined : 0, kind)
	};
}

type PlayKind = 'episode' | 'event';

export function episodePlayHref(
	e: Pick<TvEpisode, 'id' | 'is_in_library'>,
	from?: number,
	kind: PlayKind = 'episode'
): string {
	return route(
		'/play/[kind]/[id]',
		{ kind, id: e.id },
		{ debrid: e.is_in_library ? undefined : 1, from }
	);
}

/** A release can be out before the listed air date, so a copy already fetched counts as aired. */
export function isStreamable(
	e: Pick<TvEpisode, 'air_date' | 'copy_on_disk'>,
	streaming: boolean,
	now = new Date()
): boolean {
	return streaming && (!!e.copy_on_disk || !isUnaired(e, now));
}

/** The episodes either side of one, by the show's own order. */
export const neighbours = (show: ShowLike, episodeId: string) => around(inOrder(show), episodeId);

export function around(ordered: EpisodePlace[], episodeId: string) {
	const at = ordered.findIndex((x) => x.episode.id === episodeId);
	if (at < 0) return { previous: null, next: null };
	return { previous: ordered[at - 1] ?? null, next: ordered[at + 1] ?? null };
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
export function airLabel(
	ep: Pick<TvEpisode, 'air_date'>,
	now = new Date(),
	withWeekday = false
): string | undefined {
	if (!ep.air_date) return undefined;
	const d = airDay(ep.air_date);
	const weekday = withWeekday ? 'short' : undefined;
	if (isUnaired(ep, now)) {
		const sameYear = d.getFullYear() === now.getFullYear();
		return `Airs ${d.toLocaleDateString('en-GB', { weekday, day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })}`;
	}
	return d.toLocaleDateString('en-GB', {
		weekday,
		day: 'numeric',
		month: 'short',
		year: 'numeric'
	});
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

export function unwantMessage(
	r: { unwanted_count: number; auto_want_disabled: boolean },
	scope: 'show' | 'league' | 'season',
	episode = 'episode'
): string {
	const n = r.unwanted_count;
	const base = n
		? `Removed ${n} ${episode}${n === 1 ? '' : 's'} from Wanted`
		: 'Nothing was wanted';
	return r.auto_want_disabled
		? `${base}. Auto-want for this ${scope} is now off, so they stay unwanted.`
		: base;
}
