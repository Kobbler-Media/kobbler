import type { TvEpisode, TvSeason, TvShow } from '#lib/api/types.js';
import { day, drop, int, list, text, titlesList } from '#lib/media/fields.js';

export interface ShowForm {
	title: string;
	sort_title: string;
	original_title: string;
	year: string;
	status: string;
	network: string;
	content_rating: string;
	genres: string;
	first_aired: string;
	runtime: string;
	description: string;
	alternate_titles: string[];
}

export function showForm(s: TvShow): ShowForm {
	return {
		title: s.title,
		sort_title: s.sort_title ?? '',
		original_title: s.original_title ?? '',
		year: s.year?.toString() ?? '',
		status: s.status ?? '',
		network: s.network ?? '',
		content_rating: s.content_rating ?? '',
		genres: s.genres?.join(', ') ?? '',
		first_aired: s.first_aired?.slice(0, 10) ?? '',
		runtime: s.runtime?.toString() ?? '',
		description: s.description ?? '',
		alternate_titles: s.alternate_titles ?? []
	};
}

/** PATCH body: blank fields are left out, since the API keeps the stored value for a missing field. */
export function showPatch(f: ShowForm) {
	return drop({
		title: text(f.title),
		sort_title: text(f.sort_title),
		original_title: text(f.original_title),
		year: int(f.year),
		status: text(f.status),
		network: text(f.network),
		content_rating: text(f.content_rating),
		genres: list(f.genres),
		first_aired: day(f.first_aired),
		runtime: int(f.runtime),
		description: text(f.description),
		alternate_titles: titlesList(f.alternate_titles)
	});
}

export interface SeasonForm {
	season_identifier: string;
	season_sort_order: string;
	title: string;
	description: string;
	air_date: string;
	episode_count: string;
	is_special: boolean;
}

export function seasonForm(s?: TvSeason, after?: TvSeason[]): SeasonForm {
	if (s)
		return {
			season_identifier: s.season_identifier,
			season_sort_order: String(s.season_sort_order),
			title: s.title ?? '',
			description: s.description ?? '',
			air_date: s.air_date?.slice(0, 10) ?? '',
			episode_count: s.episode_count?.toString() ?? '',
			is_special: s.is_special
		};
	const next =
		Math.max(0, ...(after ?? []).filter((x) => !x.is_special).map((x) => x.season_sort_order)) + 1;
	return {
		season_identifier: String(next),
		season_sort_order: String(next),
		title: '',
		description: '',
		air_date: '',
		episode_count: '',
		is_special: false
	};
}

export function seasonCreate(f: SeasonForm) {
	const id = text(f.season_identifier);
	const order = int(f.season_sort_order) ?? int(id);
	if (!id || order === undefined) return null;
	return { season_identifier: id, season_sort_order: order, ...seasonPatch(f) };
}

export function seasonPatch(f: SeasonForm) {
	return drop({
		title: text(f.title),
		description: text(f.description),
		air_date: day(f.air_date),
		episode_count: int(f.episode_count),
		is_special: f.is_special
	});
}

export interface EpisodeForm {
	episode_identifier: string;
	episode_sort_order: string;
	title: string;
	description: string;
	air_date: string;
	runtime: string;
}

export function episodeForm(e?: TvEpisode, siblings?: TvEpisode[]): EpisodeForm {
	if (e)
		return {
			episode_identifier: e.episode_identifier,
			episode_sort_order: String(e.episode_sort_order),
			title: e.title ?? '',
			description: e.description ?? '',
			air_date: e.air_date?.slice(0, 10) ?? '',
			runtime: e.runtime?.toString() ?? ''
		};
	const next = Math.max(0, ...(siblings ?? []).map((x) => x.episode_sort_order)) + 1;
	return {
		episode_identifier: String(next),
		episode_sort_order: String(next),
		title: '',
		description: '',
		air_date: '',
		runtime: ''
	};
}

export function episodeCreate(f: EpisodeForm) {
	const id = text(f.episode_identifier);
	const order = int(f.episode_sort_order) ?? int(id);
	if (!id || order === undefined) return null;
	return { episode_identifier: id, episode_sort_order: order, ...episodePatch(f) };
}

export function episodePatch(f: EpisodeForm) {
	return drop({
		title: text(f.title),
		description: text(f.description),
		air_date: day(f.air_date),
		runtime: int(f.runtime)
	});
}
