import {
	getNewReleases,
	getPopular,
	getTrending,
	type DiscoverItem,
	type DiscoverListFilters,
	type DiscoverListName,
	type DiscoverListParams
} from '#lib/api/discover.js';
import { discoverTile } from '#lib/media/discover.js';
import type { PageRequest } from './list/endless.svelte.js';
import type { ListSpec, ListState, Option } from './list/query.js';
import type { Section } from './list/section.js';

export type ListedTitle = DiscoverItem & { id: string };

const KINDS = [
	{ id: 'all', label: 'All' },
	{ id: 'movie', label: 'Movies' },
	{ id: 'tv', label: 'TV shows' }
];

const NEWEST = { id: 'newest', label: 'Newest' };
const POPULAR = { id: 'popular', label: 'Most popular' };
const RATING = { id: 'rating', label: 'Highest rated' };

const ANY_TIME = { id: 'any', label: 'Any time' };
const MONTH = { id: '30', label: 'Past month' };
const QUARTER = { id: '90', label: 'Past 3 months' };
const YEAR = { id: '365', label: 'Past year' };

const ANY_VOTES = { id: '0', label: 'Any votes' };
const SOME_VOTES = ['10', '50', '500'].map((n) => ({ id: n, label: `${n}+ votes` }));

/** The first of each is what the list opens on. */
const LISTS: Record<
	DiscoverListName,
	Pick<ListSpec, 'path' | 'sorts'> & {
		get: typeof getNewReleases;
		days: Option[];
		votes: Option[];
		byService: boolean;
	}
> = {
	new: {
		path: '/discover/new',
		get: getNewReleases,
		sorts: [NEWEST, POPULAR, RATING],
		days: [QUARTER, MONTH, YEAR],
		votes: [...SOME_VOTES, ANY_VOTES],
		byService: true
	},
	popular: {
		path: '/discover/popular',
		get: getPopular,
		sorts: [POPULAR, NEWEST, RATING],
		days: [ANY_TIME, MONTH, QUARTER, YEAR],
		votes: [{ id: 'any', label: 'Any votes' }, ...SOME_VOTES],
		byService: true
	},
	trending: {
		path: '/discover/trending',
		get: getTrending,
		sorts: [{ id: 'trending', label: 'Trending' }],
		days: [ANY_TIME, MONTH, QUARTER, YEAR],
		votes: [{ id: 'any', label: 'Any votes' }, ...SOME_VOTES],
		byService: false
	}
};

function spec(
	name: DiscoverListName,
	{ services }: DiscoverListFilters,
	shown: ReadonlySet<string>
): ListSpec {
	const { path, sorts, days, votes, byService } = LISTS[name];
	return {
		path,
		noun: ['title', 'titles'],
		filters: shown.has('movies') && shown.has('tv') ? KINDS : KINDS.slice(0, 1),
		sorts,
		oneSort: true,
		genres: true,
		searchable: false,
		extras: {
			days: { label: 'Released', options: days },
			score: {
				label: 'Score',
				options: [
					{ id: 'any', label: 'Any score' },
					...['5', '6', '7', '8'].map((n) => ({ id: n, label: `Rated ${n}+` }))
				]
			},
			votes: { label: 'Votes', options: votes },
			...(byService && {
				service: {
					label: 'Service',
					options: [
						{ id: 'any', label: 'Any service' },
						...services.map((s) => ({ id: String(s.id), label: s.name }))
					]
				}
			})
		}
	};
}

const unlessAny = (v: string | undefined) => (v === 'any' ? undefined : v);

export function listParams(s: ListState, page: PageRequest): DiscoverListParams {
	return {
		type: s.filter === 'all' ? undefined : s.filter,
		sort: s.sort === 'trending' ? undefined : s.sort,
		days: unlessAny(s.extras.days),
		min_score: unlessAny(s.extras.score),
		min_votes: unlessAny(s.extras.votes),
		service: unlessAny(s.extras.service),
		genre: s.genre || undefined,
		cursor: page.cursor,
		limit: page.limit
	};
}

export function discoverList(
	name: DiscoverListName,
	filters: DiscoverListFilters,
	shown: ReadonlySet<string>
): Section<ListedTitle> {
	return {
		spec: spec(name, filters, shown),
		fetch: async (s, page) => {
			const found = await LISTS[name].get(listParams(s, page));
			return {
				...found,
				items: found.items.map((i) => ({ ...i, id: `${i.media_type}:${i.provider_id}` }))
			};
		},
		tile: (i) => discoverTile(i),
		seeks: () => false,
		genres: async () => filters.genres.map((name) => ({ name })),
		badge: 'discover'
	};
}
