import type { ContinueEpisode, TvEpisode, TvSeason, TvShow } from '#lib/api/types.js';
import {
	airLabel,
	around,
	isUnaired,
	locate,
	requestedSeason,
	resumeOrPlay,
	type EpisodePlace,
	type NextUp
} from '#lib/tv/episodes.js';

type ShowLike = { seasons?: TvSeason[]; continue_episode?: ContinueEpisode | null };

export function eventName(e: Pick<TvEpisode, 'title' | 'episode_sort_order'>): string {
	return e.title?.trim() || `Event ${e.episode_sort_order}`;
}

export function seasonName(s: Pick<TvSeason, 'title' | 'season_identifier'>): string {
	return s.title?.trim() || `Season ${s.season_identifier}`;
}

export function eventDate(e: Pick<TvEpisode, 'air_date'>, now = new Date()): string {
	return airLabel(e, now, true) ?? 'No date yet';
}

/** Newest season first. */
export function sortedSeasons(seasons: TvSeason[] | undefined): TvSeason[] {
	return [...(seasons ?? [])].sort((a, b) => b.season_sort_order - a.season_sort_order);
}

const byDate = (a: TvEpisode, b: TvEpisode) =>
	(a.air_date ?? '').localeCompare(b.air_date ?? '') || a.episode_sort_order - b.episode_sort_order;

function inOrder(show: ShowLike): EpisodePlace[] {
	return (show.seasons ?? [])
		.flatMap((season) => (season.episodes ?? []).map((episode) => ({ season, episode })))
		.sort((a, b) => byDate(a.episode, b.episode));
}

/** Still to come, unless an early copy is already here. */
const isComing = (e: TvEpisode, now?: Date) => !e.is_in_library && isUnaired(e, now);

/** What has been on, latest first, then what is coming, soonest first. */
export function eventGroups(season: Pick<TvSeason, 'episodes'>, now?: Date) {
	const events = [...(season.episodes ?? [])].sort(byDate);
	const coming = events.filter((e) => isComing(e, now));
	const been = events.filter((e) => !isComing(e, now)).reverse();
	return [
		...(been.length ? [{ episodes: been }] : []),
		...(coming.length ? [{ label: 'Coming up', episodes: coming }] : [])
	];
}

/** The event you are part way through, else the latest one here you haven't seen. Nobody starts
 *  a season over, so there is nothing to offer once everything is watched. */
export function nextUp(show: ShowLike): NextUp | null {
	const here = inOrder(show).filter((x) => x.episode.is_in_library);
	const cont = show.continue_episode;
	const started = cont && here.find((x) => x.episode.id === cont.episode_id);
	const place = started || here.findLast((x) => !x.episode.watched);
	if (!place) return null;
	const saved = started ? (cont.position_seconds ?? 0) : 0;
	return resumeOrPlay(place, saved, eventName(place.episode), 'event');
}

/** The asked-for season, else the one with the event to watch, else the one under way. */
export function pickSeason(
	show: ShowLike,
	requested?: string | null,
	now?: Date
): string | undefined {
	const seasons = sortedSeasons(show.seasons);
	const here =
		requestedSeason(seasons, requested) ??
		(locate(show, show.continue_episode?.episode_id) ?? nextUp(show))?.season ??
		inOrder(show).findLast((x) => x.episode.air_date && !isComing(x.episode, now))?.season ??
		seasons.find((s) => s.episodes?.length) ??
		seasons[0];
	return here?.id;
}

export const neighbours = (show: ShowLike, id: string) => around(inOrder(show), id);

export function nextDate(show: Pick<TvShow, 'seasons'>, now?: Date): string | null {
	return inOrder(show).find((x) => isComing(x.episode, now))?.episode.air_date ?? null;
}
