import type { TvEpisode, TvSeason, TvShow } from '#lib/api/types.js';
import { joinMeta } from '#lib/media/format.js';
import { eventDate, eventName } from '#lib/sports/events.js';
import type { TitleAdapter } from './adapter.js';
import { episodeAdapter } from './episodeAdapter.js';
import { showAdapter } from './videoAdapter.js';

const LEAGUE_FIELDS: Record<string, string> = {
	title: 'Title',
	sort_title: 'Sort title',
	year: 'Year',
	status: 'Status',
	network: 'Sport',
	description: 'Description'
};

/** A league is edited like a show, less what TheSportsDB doesn't have: credits and other sources. */
export function leagueAdapter(league: TvShow): TitleAdapter {
	const show = showAdapter(league);
	return {
		...show,
		noun: 'league',
		sub: joinMeta('Sports league', league.network),
		handOnly: true,
		credits: undefined,
		linked: undefined,
		fields: show.fields
			.filter((f) => f.key in LEAGUE_FIELDS)
			.map((f) => ({ ...f, label: LEAGUE_FIELDS[f.key] }))
	};
}

export function eventAdapter(e: TvEpisode, season: TvSeason, league: TvShow): TitleAdapter {
	const episode = episodeAdapter(e, season, league);
	return {
		...episode,
		noun: 'event',
		title: eventName(e),
		sub: joinMeta(league.title, eventDate(e)),
		handOnly: true,
		fields: episode.fields.map((f) =>
			f.key === 'title'
				? { ...f, required: true }
				: f.key === 'air_date'
					? { ...f, label: 'Date' }
					: f
		)
	};
}
