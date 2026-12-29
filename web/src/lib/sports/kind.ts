import { refreshSportsMetadata } from '#lib/api/index.js';
import { link, route } from '#lib/shell/link.js';
import type { ShowKind } from '#lib/tv/kind.js';
import {
	eventDate,
	eventGroups,
	eventName,
	neighbours,
	nextDate,
	nextUp,
	pickSeason,
	seasonName,
	sortedSeasons
} from './events.js';

export const SPORT: ShowKind = {
	id: 'sport',
	show: 'league',
	episode: 'event',
	section: 'Sports',
	listHref: () => link('/sports'),
	showHref: (id, query) => route('/sports/[id]', { id }, query),
	seasonHref: (id, query) => route('/sports/seasons/[id]', { id }, query),
	episodeHref: (id) => route('/sports/events/[id]', { id }),
	seasonLabel: seasonName,
	seasonSubtitle: () => undefined,
	episodeName: eventName,
	ref: (_, e) => eventName(e),
	number: () => '',
	heading: (_, e) => eventName(e),
	airs: eventDate,
	seasons: sortedSeasons,
	groups: eventGroups,
	pickSeason,
	nextUp,
	neighbours,
	nextDate,
	running: 'Running',
	// TheSportsDB has no broadcaster or genre: the sport and the country are kept in their place.
	network: 'Sport',
	genres: 'Country',
	unwatchAll: 'Mark all as unwatched',
	streams: false,
	refresh: (id) => refreshSportsMetadata(id),
	source: 'thesportsdb'
};
