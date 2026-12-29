import { refreshTvShowMetadata } from '#lib/api/index.js';
import type { ContinueEpisode, TvEpisode, TvSeason, TvShow } from '#lib/api/types.js';
import { link, route } from '#lib/shell/link.js';
import {
	airLabel,
	episodeCode,
	episodeName,
	neighbours,
	nextUp,
	pickSeason,
	seasonLabel,
	seasonSubtitle,
	sortedEpisodes,
	sortedSeasons,
	type EpisodePlace,
	type NextUp
} from './episodes.js';

type Query = Record<string, string | undefined>;
type ShowLike = { seasons?: TvSeason[]; continue_episode?: ContinueEpisode | null };

export interface EpisodeGroup {
	label?: string;
	episodes: TvEpisode[];
}

/** What tells TV shows and sports leagues apart on the pages they share: what things are called,
 *  where they live, and which episode matters now. */
export interface ShowKind {
	id: 'tv' | 'sport';
	show: 'show' | 'league';
	/** Also the player's name for one. */
	episode: 'episode' | 'event';
	section: string;
	listHref: () => string;
	showHref: (id: string, query?: Query) => string;
	seasonHref: (id: string, query?: Query) => string;
	episodeHref: (id: string) => string;
	seasonLabel: (s: TvSeason) => string;
	seasonSubtitle: (s: TvSeason) => string | undefined;
	episodeName: (e: TvEpisode) => string;
	/** An episode in a sentence or on a button: "S1 E2", or the event's name. */
	ref: (s: TvSeason, e: TvEpisode) => string;
	/** The number in front of the name in a list; events have none. */
	number: (e: TvEpisode) => string;
	/** Number and name together. */
	heading: (s: TvSeason, e: TvEpisode) => string;
	airs: (e: TvEpisode, now?: Date) => string | undefined;
	seasons: (seasons: TvSeason[] | undefined) => TvSeason[];
	/** A season's episodes in the order they are listed. */
	groups: (s: TvSeason, now?: Date) => EpisodeGroup[];
	pickSeason: (show: ShowLike, requested?: string | null) => string | undefined;
	nextUp: (show: ShowLike, streaming?: boolean) => NextUp | null;
	neighbours: (
		show: ShowLike,
		episodeId: string
	) => { previous: EpisodePlace | null; next: EpisodePlace | null };
	/** The day the next one is out. */
	nextDate: (show: TvShow) => string | null;
	/** What a show that is still being made is called. */
	running: string;
	network: string;
	genres: string;
	unwatchAll: string;
	/** Whether lists offer to play episodes without a file. Their own pages always do. */
	streams: boolean;
	refresh: (id: string) => Promise<void>;
	/** The metadata source a show has to be matched to before it can be refreshed. */
	source: string;
}

export const TV: ShowKind = {
	id: 'tv',
	show: 'show',
	episode: 'episode',
	section: 'TV shows',
	listHref: () => link('/tv'),
	showHref: (id, query) => route('/tv/[id]', { id }, query),
	seasonHref: (id, query) => route('/tv/seasons/[id]', { id }, query),
	episodeHref: (id) => route('/tv/episodes/[id]', { id }),
	seasonLabel,
	seasonSubtitle,
	episodeName,
	ref: episodeCode,
	number: (e) => `E${e.episode_identifier}`,
	heading: (s, e) => `${episodeCode(s, e)} · ${episodeName(e)}`,
	airs: airLabel,
	seasons: sortedSeasons,
	groups: (s) => [{ episodes: sortedEpisodes(s) }],
	pickSeason,
	nextUp,
	neighbours,
	nextDate: (show) =>
		['continuing', 'returning series'].includes(show.status ?? '') ? show.next_airing : null,
	running: 'Returning',
	network: 'Network',
	genres: 'Genres',
	unwatchAll: 'Rewatch from the start',
	streams: true,
	refresh: (id) => refreshTvShowMetadata(id),
	source: 'tmdb_id'
};

export interface Option {
	id: string;
	label: string;
	help: string;
}

export function autoWant({ episode }: Pick<ShowKind, 'episode'>): Option[] {
	return [
		{
			id: 'all',
			label: `All ${episode}s`,
			help: `Every ${episode} without a file, now and as they air`
		},
		{ id: 'new_only', label: `New ${episode}s`, help: `Only ${episode}s around their air date` },
		{
			id: 'fill_gaps',
			label: 'Gaps only',
			help: `Missing ${episode}s between the ones you have`
		},
		{ id: 'none', label: 'Nothing', help: 'Keep what you have and ask for nothing more' }
	];
}

export const seasonAutoWant = (kind: Pick<ShowKind, 'show' | 'episode'>): Option[] => [
	{ id: 'inherit', label: `Same as ${kind.show}`, help: '' },
	...autoWant(kind)
];
