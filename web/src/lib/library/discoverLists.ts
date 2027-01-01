import {
	findKeywords,
	findStudios,
	getNewReleases,
	getPopular,
	getTrending,
	getUpcomingTitles,
	type DiscoverItem,
	type DiscoverListFilters,
	type DiscoverListName,
	type DiscoverListParams,
	type ListNarrowing
} from '#lib/api/discover.js';
import { hasGenre } from '#lib/media/browse.js';
import { discoverTile, URL_NAMES } from '#lib/media/discover.js';
import type { PageRequest } from './list/endless.svelte.js';
import type { Extra, ListSpec, ListState, Option } from './list/query.js';
import type { Section } from './list/section.js';

export type ListedTitle = DiscoverItem & { id: string };

const KINDS = [
	{ id: 'all', label: 'All' },
	{ id: 'movie', label: 'Movies' },
	{ id: 'tv', label: 'TV shows' }
];

/** For lists that come in one order. */
const OWN_ORDER = { id: 'own', label: 'As listed' };
const NEWEST = { id: 'newest', label: 'Newest' };
const POPULAR = { id: 'popular', label: 'Most popular' };
const RATING = { id: 'rating', label: 'Highest rated' };

const ANY_TIME = { id: 'any', label: 'Any time' };
const MONTH = { id: '30', label: 'Past month' };
const QUARTER = { id: '90', label: 'Past 3 months' };
const YEAR = { id: '365', label: 'Past year' };

const ANY_VOTES = { id: '0', label: 'Any votes' };
const SOME_VOTES = ['10', '50', '500'].map((n) => ({ id: n, label: `${n}+ votes` }));
const DATES = [ANY_TIME, MONTH, QUARTER, YEAR];
const VOTES = [{ id: 'any', label: 'Any votes' }, ...SOME_VOTES];

/** The first of each is what the list opens on. */
const LISTS: Record<
	DiscoverListName,
	Pick<ListSpec, 'path' | 'sorts'> & {
		get: typeof getNewReleases;
		days: Option[];
		votes: Option[];
	}
> = {
	new: {
		path: '/discover/new',
		get: getNewReleases,
		sorts: [NEWEST, POPULAR, RATING],
		days: [QUARTER, MONTH, YEAR],
		votes: [...SOME_VOTES, ANY_VOTES]
	},
	popular: {
		path: '/discover/popular',
		get: getPopular,
		sorts: [POPULAR, NEWEST, RATING],
		days: DATES,
		votes: VOTES
	},
	trending: {
		path: '/discover/trending',
		get: getTrending,
		sorts: [OWN_ORDER],
		days: DATES,
		votes: VOTES
	},
	upcoming: {
		path: '/discover/upcoming',
		get: getUpcomingTitles,
		sorts: [OWN_ORDER],
		days: [
			ANY_TIME,
			{ id: '30', label: 'Next month' },
			{ id: '90', label: 'Next 3 months' },
			{ id: '365', label: 'Next year' }
		],
		votes: []
	}
};

/** The headings filters are gathered under. */
const WHEN = 'Released';
const FROM = 'Where it is from';
const ABOUT = 'About';
const RATINGS = 'Ratings';
const DETAILS = 'Details';

const options = (list: readonly { id: string | number; name: string }[]): Option[] =>
	list.map((x) => ({ id: String(x.id), label: x.name }));

const orAny = (label: string, list: Option[]): Option[] => [{ id: 'any', label }, ...list];

/** What TMDB can narrow New Releases and Popular by. Trending comes as it is. */
const narrowing = (f: DiscoverListFilters): Record<string, Extra> => ({
	service: { label: 'Streaming on', section: FROM, kind: 'ids', from: options(f.services) },
	keywords: {
		label: 'About',
		section: ABOUT,
		kind: 'ids',
		hint: 'Heist, time travel…',
		find: async (by) => options(await findKeywords(by))
	},
	without_keywords: {
		label: 'Not about',
		section: ABOUT,
		kind: 'ids',
		hint: 'Anything to leave out',
		find: async (by) => options(await findKeywords(by))
	},
	studio: {
		label: 'Studio',
		section: FROM,
		only: 'movie',
		kind: 'ids',
		hint: 'A24, Pixar…',
		single: true,
		find: async (by) => options(await findStudios(by))
	},
	certificate: {
		label: 'Age rating',
		section: DETAILS,
		only: 'movie',
		options: orAny(
			'Any rating',
			f.certificates.map((c) => ({ id: c, label: c }))
		)
	},
	network: {
		label: 'Network',
		section: FROM,
		only: 'tv',
		options: orAny('Any network', options(f.networks))
	},
	status: {
		label: 'Status',
		section: DETAILS,
		only: 'tv',
		options: orAny('Any status', [
			{ id: 'returning', label: 'Still running' },
			{ id: 'ended', label: 'Ended' },
			{ id: 'cancelled', label: 'Cancelled' }
		])
	},
	runtime_min: { label: 'Runs at least', section: DETAILS, kind: 'number', hint: 'minutes' },
	runtime_max: { label: 'Runs at most', section: DETAILS, kind: 'number', hint: 'minutes' }
});

const WINDOW: Extra = {
	label: 'Trending',
	options: [
		{ id: 'week', label: 'This week' },
		{ id: 'day', label: 'Today' }
	]
};

const OWNED = [
	{ id: 'hide', label: 'Hide them' },
	{ id: 'show', label: 'Show them' }
];

const SCORE: Extra = {
	label: 'Score',
	section: RATINGS,
	options: orAny(
		'Any score',
		['5', '6', '7', '8'].map((n) => ({ id: n, label: `Rated ${n}+` }))
	)
};

const behindMore = (extras: Record<string, Extra>): Record<string, Extra> =>
	Object.fromEntries(Object.entries(extras).map(([k, x]) => [k, { ...x, more: true }]));

function spec(
	name: DiscoverListName,
	filters: DiscoverListFilters,
	shown: ReadonlySet<string>
): ListSpec {
	const { path, sorts, days, votes } = LISTS[name];
	return videoSpec(path, sorts, filters, shown, {
		...(name === 'trending' && { window: WINDOW }),
		days: { label: 'Released', section: WHEN, options: days },
		// Nobody has rated what isn't out.
		...(name !== 'upcoming' && { score: SCORE }),
		...behindMore({
			...(name !== 'trending' && narrowing(filters)),
			...anyList(filters),
			...(votes.length && { votes: { label: 'Votes', section: RATINGS, options: votes } })
		})
	});
}

const BETWEEN: Record<string, Extra> = {
	from: { label: 'From', section: WHEN, kind: 'date' },
	to: { label: 'Until', section: WHEN, kind: 'date' }
};

const SOURCES = ['studio', 'network', 'keywords'];

/** The server leaves the language open for a list of a studio, a network or a subject. */
export const filtersFor = (f: DiscoverListFilters, asked: URLSearchParams): DiscoverListFilters =>
	SOURCES.some((name) => asked.get(name)) ? { ...f, default_language: 'any' } : f;

/** What the server does unasked comes first, as that is what a list opens on. */
function languages(f: DiscoverListFilters): Option[] {
	const all = orAny('Any language', options(f.languages));
	const usual = all.filter((o) => o.id === f.default_language);
	return [...usual, ...all.filter((o) => !usual.includes(o))];
}

/** What every list can be narrowed by. */
const anyList = (f: DiscoverListFilters): Record<string, Extra> => ({
	language: {
		label: 'Language',
		options: languages(f)
	},
	...BETWEEN,
	owned: { label: 'Titles you have', options: f.hides_owned ? OWNED : OWNED.toReversed() }
});

/** The Discover page: one set of filters over all of its rows. */
export const browseSpec = (f: DiscoverListFilters, shown: ReadonlySet<string>): ListSpec =>
	videoSpec('/discover', [OWN_ORDER], f, shown, {
		// First here too, as in the lists.
		...behindMore(BETWEEN),
		score: SCORE,
		...behindMore({ ...narrowing(f), ...anyList(f) })
	});

function videoSpec(
	path: ListSpec['path'],
	sorts: ListSpec['sorts'],
	filters: DiscoverListFilters,
	shown: ReadonlySet<string>,
	extras: Record<string, Extra>
): ListSpec {
	const kinds = KINDS.filter((k) => k.id === 'all' || shown.has(k.id === 'tv' ? 'tv' : 'movies'));
	return {
		path,
		noun: ['title', 'titles'],
		filters: kinds.length > 2 ? kinds : KINDS.slice(0, 1),
		segmented: true,
		sorts,
		oneSort: true,
		genres: true,
		genreFits: (genre, filter) => hasGenre(filters, genre, shown, filter),
		searchable: false,
		extras: Object.fromEntries(
			Object.entries(extras).filter(([, x]) => !x.only || kinds.some((k) => k.id === x.only))
		)
	};
}

const API_NAMES = Object.fromEntries(Object.entries(URL_NAMES).map(([api, url]) => [url, api]));

/** Left out where the choice is what the server does anyway. */
const UNSAID = new Set(['', 'any', 'week', OWN_ORDER.id]);

/** What a Home row keeps of a list. Whether titles you have are hidden is one setting for all. */
export function rowParams(
	s: ListState,
	f: Pick<DiscoverListFilters, 'default_language'>
): ListNarrowing {
	const { owned: _, language, ...extras } = s.extras;
	const dated = extras.from || extras.to;
	const said = Object.entries({
		filter: s.filter === 'all' ? '' : s.filter,
		sort: s.sort,
		genre: s.genre,
		...extras,
		days: dated ? '' : (extras.days ?? '')
	}).filter(([, v]) => !UNSAID.has(v));
	return {
		...Object.fromEntries(said.map(([k, v]) => [API_NAMES[k] ?? k, v])),
		...(language && language !== f.default_language && { language })
	};
}

const LIST_TITLES: Record<DiscoverListName, { of: string; alone: string }> = {
	new: { of: 'New', alone: 'New releases' },
	popular: { of: 'Popular', alone: '' },
	trending: { of: 'Trending', alone: 'Trending' },
	upcoming: { of: 'Upcoming', alone: 'Upcoming' }
};

const OF_KIND: Record<string, string> = { movie: 'movies', tv: 'shows' };

/** What a list is called: by the genre, network or studio it was opened from, when there is one.
 *  Popular is only the order such a list comes in, so its name goes; the others keep theirs. */
export function listTitle(
	name: DiscoverListName,
	s: ListState,
	f: Pick<DiscoverListFilters, 'networks' | 'studios'>
): string {
	const named = (from: { id: number; name: string }[], id = '') =>
		from.find((x) => String(x.id) === id)?.name;
	const what = [
		named(f.networks, s.extras.network) ?? named(f.studios, s.extras.studio),
		s.genre && [s.genre, OF_KIND[s.filter]].filter(Boolean).join(' ')
	].filter(Boolean);
	const { of, alone } = LIST_TITLES[name];
	if (!what.length) return `${of} ${OF_KIND[s.filter] ?? 'movies and shows'}`;
	return [alone, ...what].filter(Boolean).join(' · ');
}

/** What to ask the server for. Titles you have are its own business until someone says otherwise:
 *  "show" would also bring back the wanted ones it leaves out. */
export function narrowed(
	s: ListState,
	f: Pick<DiscoverListFilters, 'hides_owned' | 'default_language'>
): DiscoverListParams {
	const usual = f.hides_owned ? 'hide' : 'show';
	return { ...rowParams(s, f), owned: s.extras.owned === usual ? undefined : s.extras.owned };
}

export function listParams(
	s: ListState,
	f: Pick<DiscoverListFilters, 'hides_owned' | 'default_language'>,
	page: PageRequest
): DiscoverListParams {
	return { ...narrowed(s, f), cursor: page.cursor, limit: page.limit };
}

export function discoverList(
	name: DiscoverListName,
	filters: DiscoverListFilters,
	shown: ReadonlySet<string>
): Section<ListedTitle> {
	return {
		spec: spec(name, filters, shown),
		fetch: async (s, page) => {
			const found = await LISTS[name].get(listParams(s, filters, page));
			return {
				...found,
				items: found.items.map((i) => ({ ...i, id: `${i.media_type}:${i.provider_id}` }))
			};
		},
		tile: (i) => discoverTile(i),
		seeks: () => false,
		genres: async (s) =>
			filters.genres
				.filter((name) => hasGenre(filters, name, shown, s.filter))
				.map((name) => ({ name })),
		badge: 'discover'
	};
}
