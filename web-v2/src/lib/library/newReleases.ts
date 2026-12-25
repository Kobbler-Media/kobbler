import {
	getNewReleases,
	type DiscoverItem,
	type NewReleaseFilters,
	type NewReleaseParams
} from '#lib/api/discover.js';
import { discoverTile } from '#lib/media/discover.js';
import { joinMeta } from '#lib/media/format.js';
import type { PageRequest } from './list/endless.svelte.js';
import type { ListSpec, ListState } from './list/query.js';
import type { Section } from './list/section.js';

export type NewRelease = DiscoverItem & { id: string };

const KINDS = [
	{ id: 'all', label: 'All' },
	{ id: 'movie', label: 'Movies' },
	{ id: 'tv', label: 'TV shows' }
];

function spec({ services }: NewReleaseFilters, shown: ReadonlySet<string>): ListSpec {
	return {
		path: '/discover/new',
		noun: ['title', 'titles'],
		filters: shown.has('movies') && shown.has('tv') ? KINDS : KINDS.slice(0, 1),
		sorts: [
			{ id: 'newest', label: 'Newest' },
			{ id: 'popular', label: 'Most popular' },
			{ id: 'rating', label: 'Highest rated' }
		],
		oneSort: true,
		genres: true,
		searchable: false,
		extras: {
			days: {
				label: 'Released',
				options: [
					{ id: '90', label: 'Past 3 months' },
					{ id: '30', label: 'Past month' },
					{ id: '365', label: 'Past year' }
				]
			},
			score: {
				label: 'Score',
				options: [
					{ id: 'any', label: 'Any score' },
					...['5', '6', '7', '8'].map((n) => ({ id: n, label: `Rated ${n}+` }))
				]
			},
			votes: {
				label: 'Votes',
				options: [
					...['10', '50', '500'].map((n) => ({ id: n, label: `${n}+ votes` })),
					{ id: '0', label: 'Any votes' }
				]
			},
			service: {
				label: 'Service',
				options: [
					{ id: 'any', label: 'Any service' },
					...services.map((s) => ({ id: String(s.id), label: s.name }))
				]
			}
		}
	};
}

const unlessAny = (v: string) => (v === 'any' ? undefined : v);

export function releaseParams(s: ListState, page: PageRequest): NewReleaseParams {
	return {
		type: s.filter === 'all' ? undefined : s.filter,
		sort: s.sort,
		days: s.extras.days,
		min_score: unlessAny(s.extras.score),
		min_votes: s.extras.votes,
		service: unlessAny(s.extras.service),
		genre: s.genre || undefined,
		cursor: page.cursor,
		limit: page.limit
	};
}

export function newReleases(
	filters: NewReleaseFilters,
	shown: ReadonlySet<string>
): Section<NewRelease> {
	return {
		spec: spec(filters, shown),
		fetch: async (s, page) => {
			const found = await getNewReleases(releaseParams(s, page));
			return {
				...found,
				items: found.items.map((i) => ({ ...i, id: `${i.media_type}:${i.provider_id}` }))
			};
		},
		tile: (i) => {
			const tile = discoverTile(i);
			return { ...tile, meta: joinMeta(tile.meta, i.rating ? i.rating.toFixed(1) : undefined) };
		},
		seeks: () => false,
		genres: async () => filters.genres.map((name) => ({ name })),
		badge: 'discover'
	};
}
