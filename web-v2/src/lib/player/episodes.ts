import type { TvEpisode, TvSeason } from '#lib/api/types.js';
import { formatRuntime } from '#lib/media/format.js';

const num = (s: string) => s.replace(/^0+(?=\d)/, '');

export const seasonName = (s: TvSeason, short = false): string =>
	s.is_special
		? 'Specials'
		: short
			? `S${num(s.season_identifier)}`
			: `Season ${num(s.season_identifier)}`;

export const episodeCode = (s: TvSeason, e: TvEpisode): string =>
	`${s.is_special ? '' : `S${num(s.season_identifier)} `}E${num(e.episode_identifier)}`;

export const episodeName = (e: TvEpisode): string =>
	e.title || `Episode ${num(e.episode_identifier)}`;

/** The seasons in viewing order, with the specials after them. */
export function inOrder(seasons: TvSeason[]): TvSeason[] {
	return seasons
		.map((s) => ({
			...s,
			episodes: (s.episodes ?? []).toSorted((a, b) => a.episode_sort_order - b.episode_sort_order)
		}))
		.sort(
			(a, b) =>
				Number(a.is_special) - Number(b.is_special) || a.season_sort_order - b.season_sort_order
		);
}

/** Why an episode cannot be played, or null when it can. */
export function unavailable(e: TvEpisode, streams: boolean, now = new Date()): string | null {
	if (e.is_in_library || e.copy_on_disk) return null;
	if (e.air_date && new Date(`${e.air_date.slice(0, 10)}T00:00`) > now)
		return new Date(`${e.air_date.slice(0, 10)}T00:00`).toLocaleDateString('en-GB', {
			day: 'numeric',
			month: 'short',
			year: 'numeric'
		});
	return streams ? null : 'not in the library';
}

export function episodeNote(s: TvSeason, e: TvEpisode, streams: boolean, now?: Date): string {
	return [
		episodeCode(s, e),
		e.watched && 'watched',
		e.runtime && formatRuntime(e.runtime),
		unavailable(e, streams, now)
	]
		.filter(Boolean)
		.join(', ');
}

/** The episode before this one, in the season before when this one opens its season. */
export function episodeBefore(seasons: TvSeason[], id: string, streams: boolean): TvEpisode | null {
	const list = inOrder(seasons);
	const season = list.find((s) => s.episodes.some((e) => e.id === id));
	if (!season) return null;
	const all = list.filter((s) => s.is_special === season.is_special).flatMap((s) => s.episodes);
	const at = all.findIndex((e) => e.id === id);
	return all.slice(0, at).findLast((e) => unavailable(e, streams) === null) ?? null;
}
