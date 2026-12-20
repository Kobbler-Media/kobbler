import {
	getSportsLeagueAvailableLetters,
	getSportsLeagueFirstByLetter,
	getSportsLeagues
} from '#lib/api/index.js';
import { STORAGE_SORTS } from '#lib/library/list/sorts.js';
import { showSection } from '#lib/tv/list.js';
import { SPORT } from './kind.js';

export const leagues = showSection(
	SPORT,
	{
		path: '/sports',
		noun: ['league', 'leagues'],
		filters: [
			{ id: 'all', label: 'All' },
			{ id: 'library', label: 'In library' },
			{ id: 'wanted', label: 'Wanted' },
			{ id: 'returning', label: 'Running' },
			{ id: 'ended', label: 'Ended' }
		],
		sorts: [
			{ id: 'title', label: 'A to Z' },
			{ id: 'created_at', label: 'Recently added' },
			{ id: 'next_airing', label: 'Next event' },
			...STORAGE_SORTS
		]
	},
	{
		list: getSportsLeagues,
		letters: getSportsLeagueAvailableLetters,
		firstByLetter: getSportsLeagueFirstByLetter
	}
);
