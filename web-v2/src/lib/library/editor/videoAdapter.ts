import * as api from '#lib/api/index.js';
import type { Movie, TvShow, VideoTitleDetails } from '#lib/api/types.js';
import { joinMeta } from '#lib/media/format.js';
import { movieForm, moviePatch, type MovieForm } from '#lib/movie/forms.js';
import { showForm, showPatch, type ShowForm } from '#lib/tv/forms.js';
import type { Candidate, DetailField, Match, TitleAdapter } from './adapter.js';
import type { FieldSpec } from './sources.js';
import {
	findVideoSources,
	linkedIdentifiers,
	providerIdFor,
	videoImages,
	videoValues,
	type VideoKind
} from './video.js';

// Sports leagues come from TheSportsDB, which has no movies or shows to compare.
const SKIP = ['thesportsdb'];
const ART = ['poster', 'backdrop', 'logo'] as const;

const LABEL: Record<string, string> = {
	tmdb: 'TMDB',
	omdb: 'IMDb',
	tvdb: 'TVDB',
	tvmaze: 'TVmaze'
};
const label = (p: string, names: Record<string, string>) => names[p] ?? LABEL[p] ?? p;

const common = (lengthLabel: string): DetailField[] => [
	{ key: 'content_rating', label: 'Rating', input: 'text' },
	{ key: 'runtime', label: lengthLabel, input: 'number', maxlength: 4 },
	{ key: 'genres', label: 'Genres', input: 'chips', wide: true },
	{
		key: 'alternate_titles',
		label: 'Other titles',
		input: 'titles',
		wide: true,
		placeholder: 'Names it also goes by, used when searching for downloads'
	},
	{ key: 'description', label: 'Description', input: 'textarea', wide: true }
];

const MOVIE_FIELDS: DetailField[] = [
	{ key: 'title', label: 'Title', input: 'text', wide: true, required: true },
	{ key: 'original_title', label: 'Original title', input: 'text' },
	{ key: 'sort_title', label: 'Sort title', input: 'text' },
	{ key: 'year', label: 'Year', input: 'number', maxlength: 4 },
	{ key: 'release_date', label: 'Released', input: 'date' },
	...common('Length (minutes)')
];

const SHOW_FIELDS: DetailField[] = [
	{ key: 'title', label: 'Title', input: 'text', wide: true, required: true },
	{ key: 'original_title', label: 'Original title', input: 'text' },
	{ key: 'sort_title', label: 'Sort title', input: 'text' },
	{ key: 'year', label: 'Year', input: 'number', maxlength: 4 },
	{
		key: 'status',
		label: 'Status',
		input: 'select',
		options: [
			{ value: '', label: 'Unknown' },
			{ value: 'continuing', label: 'Still airing' },
			{ value: 'ended', label: 'Ended' },
			{ value: 'canceled', label: 'Canceled' },
			{ value: 'upcoming', label: 'Upcoming' }
		]
	},
	{ key: 'network', label: 'Network', input: 'text' },
	{ key: 'first_aired', label: 'First aired', input: 'date' },
	...common('Episode length (minutes)')
];

const compareSpecs = (kind: VideoKind): FieldSpec[] => [
	{ key: 'title', label: 'Title', kind: 'text' },
	{ key: 'original_title', label: 'Original title', kind: 'text' },
	{ key: 'year', label: 'Year', kind: 'text' },
	kind === 'movie'
		? { key: 'release_date', label: 'Released', kind: 'text' }
		: { key: 'first_aired', label: 'First aired', kind: 'text' },
	...(kind === 'tv' ? [{ key: 'network', label: 'Network', kind: 'text' } as FieldSpec] : []),
	{ key: 'content_rating', label: 'Rating', kind: 'text' },
	{ key: 'runtime', label: 'Length', kind: 'text' },
	{ key: 'description', label: 'Description', kind: 'long' },
	{ key: 'genres', label: 'Genres', kind: 'list', combine: true },
	{ key: 'alternate_titles', label: 'Other titles', kind: 'list', combine: true, array: true },
	{ key: 'poster', label: 'Poster', kind: 'art' },
	{ key: 'backdrop', label: 'Backdrop', kind: 'art' },
	{ key: 'logo', label: 'Logo', kind: 'art' }
];

function toMatch(
	kind: VideoKind,
	d: VideoTitleDetails,
	byTitle: boolean,
	names: Record<string, string>
): Match {
	return {
		provider: d.provider,
		label: label(d.provider, names),
		title: d.title,
		meta: joinMeta(d.year, d.network, d.cast?.length ? `${d.cast.length} cast` : null),
		art: d.poster_url,
		byTitle,
		values: videoValues(kind, d),
		images: videoImages(d),
		credits: { cast: d.cast ?? [], crew: d.crew ?? [] },
		raw: d
	};
}

type Item = (Movie | TvShow) & { identifiers: Record<string, unknown> };

function videoAdapter(
	kind: VideoKind,
	item: Item,
	base: Pick<TitleAdapter, 'sub' | 'fields' | 'form' | 'art'> & {
		update: (patch: Record<string, unknown>) => Promise<void>;
		patch: (f: never) => Record<string, unknown>;
	}
): TitleAdapter {
	let names: Record<string, string> = {};
	const details = (p: string, id: string) =>
		kind === 'movie' ? api.getVideoMovieDetails(id, p) : api.getVideoTvDetails(id, p);
	return {
		noun: kind === 'movie' ? 'movie' : 'TV show',
		title: item.title,
		sub: base.sub,
		posterRatio: '2 / 3',
		poster: item.poster_url,
		form: base.form,
		fields: base.fields,
		compare: compareSpecs(kind),
		art: base.art,
		linked: Object.keys(LABEL)
			.filter((p) => providerIdFor(p, item.identifiers))
			.map((p) => LABEL[p]),
		credits: {
			cast: item.cast,
			crew: item.crew,
			saveCast: (c) =>
				kind === 'movie' ? api.replaceMovieCast(item.id, c) : api.replaceTvShowCast(item.id, c),
			saveCrew: (c) =>
				kind === 'movie' ? api.replaceMovieCrew(item.id, c) : api.replaceTvShowCrew(item.id, c),
			importFrom: async (m, mode) => {
				await api.importCredits(kind, item.id, {
					provider: m.provider,
					mode,
					cast: m.credits?.cast ?? [],
					crew: m.credits?.crew ?? []
				});
			}
		},
		genres: async () =>
			(kind === 'movie' ? await api.getMovieGenres() : await api.getTvShowGenres()).map((g) => ({
				name: g.name,
				sub: `${g.count} in your library`
			})),
		find: async () => {
			const capability = kind === 'movie' ? 'movie_details' : 'tv_details';
			const providers = (await api.getVideoMetadataProviders()).filter(
				(p) => p.enabled && p.capabilities?.includes(capability) && !SKIP.includes(p.provider_type)
			);
			names = Object.fromEntries(providers.map((p) => [p.provider_type, p.display_name]));
			const out = await findVideoSources(
				{ title: item.title, year: item.year, identifiers: item.identifiers },
				providers.map((p) => p.provider_type),
				{
					get: details,
					search: (p, title, year) =>
						kind === 'movie'
							? api.searchMovies(title, { provider: p, year: year ?? undefined })
							: api.searchTvShows(title, { provider: p })
				}
			);
			return {
				matches: out.found.map((f) => toMatch(kind, f.details, f.byTitle, names)),
				failed: out.failed.map((p) => label(p, names)),
				missing: out.missing.map((p) => label(p, names)),
				asked: providers.length
			};
		},
		candidates: async (provider, q): Promise<Candidate[]> => {
			const hits =
				kind === 'movie'
					? await api.searchMovies(q, { provider })
					: await api.searchTvShows(q, { provider });
			return hits.slice(0, 8).map((h) => ({
				id: h.external_id,
				title: h.title,
				meta: joinMeta(h.year, (h as { network?: string | null }).network),
				art: h.poster_url
			}));
		},
		pick: async (provider, id) => toMatch(kind, await details(provider, id), true, names),
		save: async ({ form, original, linked }) => {
			const patch = base.patch(form as never);
			for (const k of ART) if (form[k] && form[k] !== original[k]) patch[`${k}_url`] = form[k];
			const ids = linkedIdentifiers(
				item.identifiers,
				linked.map((m) => m.raw as VideoTitleDetails)
			);
			if (ids) patch.identifiers = ids;
			await base.update(patch);
		}
	};
}

export function movieAdapter(movie: Movie): TitleAdapter {
	return videoAdapter('movie', movie, {
		sub: joinMeta('Movie', movie.year, movie.content_rating),
		fields: MOVIE_FIELDS,
		form: {
			...movieForm(movie),
			poster: movie.poster_url,
			backdrop: movie.backdrop_url,
			logo: movie.logo_url
		},
		art: [
			{
				key: 'poster',
				label: 'Poster',
				ratio: '2 / 3',
				current: movie.poster_url,
				upload: (f) => api.uploadMoviePoster(movie.id, f)
			},
			{
				key: 'backdrop',
				label: 'Backdrop',
				ratio: '16 / 9',
				current: movie.backdrop_url,
				upload: (f) => api.uploadMovieBackdrop(movie.id, f)
			},
			{
				key: 'logo',
				label: 'Logo',
				ratio: '16 / 9',
				fit: 'contain',
				current: movie.logo_url,
				upload: (f) => api.uploadMovieLogo(movie.id, f)
			}
		],
		patch: (f: MovieForm) => moviePatch(f),
		update: (p) => api.updateMovie(movie.id, p)
	});
}

export function showAdapter(show: TvShow): TitleAdapter {
	return videoAdapter('tv', show, {
		sub: joinMeta('TV show', show.year, show.network),
		fields: SHOW_FIELDS,
		form: {
			...showForm(show),
			poster: show.poster_url,
			backdrop: show.backdrop_url,
			logo: show.logo_url
		},
		art: [
			{
				key: 'poster',
				label: 'Poster',
				ratio: '2 / 3',
				current: show.poster_url,
				upload: (f) => api.uploadTvShowPoster(show.id, f)
			},
			{
				key: 'backdrop',
				label: 'Backdrop',
				ratio: '16 / 9',
				current: show.backdrop_url,
				upload: (f) => api.uploadTvShowBackdrop(show.id, f)
			},
			{
				key: 'logo',
				label: 'Logo',
				ratio: '16 / 9',
				fit: 'contain',
				current: show.logo_url,
				upload: (f) => api.uploadTvShowLogo(show.id, f)
			}
		],
		patch: (f: ShowForm) => showPatch(f),
		update: (p) => api.updateTvShow(show.id, p)
	});
}
