import {
	addDiscoverTitle,
	addDiscoverToWatchlist,
	addToShelf,
	bulkUpdateSeasonWatchState,
	bulkUpdateShowWatchState,
	createMovie,
	createTvShow,
	setTvShowAutoWant,
	updateEpisodeWatchState,
	updateMovieWatchState,
	updateReadingData,
	updateTvShowRating,
	wantBook,
	wantDiscoverEpisode,
	wantDiscoverSeason,
	wantMovie,
	type DiscoverDetailResponse
} from '#lib/api/index.js';
import type { ReleaseDates } from '#lib/api/types.js';
import { route } from '#lib/shell/link.js';
import { showStatusLabel } from '#lib/tv/list.js';

export interface DiscoverSeason {
	season_number: number;
	episode_count?: number;
	air_date?: string;
	title?: string;
}

export interface DiscoverCast {
	name: string;
	/** Who this is to the provider. */
	external_id?: string | null;
	character?: string;
	profile_url?: string;
}

export interface DiscoverTitle {
	title: string;
	year: number | null;
	description: string | null;
	tagline: string | null;
	posterUrl: string | null;
	backdropUrl: string | null;
	logoUrl: string | null;
	genres: string[];
	rating: number | null;
	ratingCount: number | null;
	runtime: number | null;
	releaseDate: string | null;
	releaseDates: Partial<ReleaseDates> | null;
	status: string | null;
	network: string | null;
	contentRating: string | null;
	identifiers: Record<string, string>;
	cast: DiscoverCast[];
	seasons: DiscoverSeason[];
	authors: string[];
	publisher: string | null;
	pageCount: number | null;
	isbn: string | null;
}

/** The detail endpoint returns the provider's own record; read it defensively. */
export function parseDiscoverDetail(detail: DiscoverDetailResponse): DiscoverTitle {
	const d = detail.details ?? {};
	const str = (k: string) => (typeof d[k] === 'string' && d[k] ? (d[k] as string) : null);
	const num = (k: string) => (typeof d[k] === 'number' ? (d[k] as number) : null);
	const list = <T>(k: string) => (Array.isArray(d[k]) ? (d[k] as T[]) : []);
	const pub = str('publish_date');
	const ids = (d.identifiers && typeof d.identifiers === 'object' ? d.identifiers : {}) as Record<
		string,
		unknown
	>;
	return {
		title: str('title') ?? '',
		year: num('year') ?? (pub && /^\d{4}/.test(pub) ? parseInt(pub, 10) : null),
		description: str('description') ?? str('overview'),
		tagline: str('tagline'),
		posterUrl: str('poster_url') ?? str('cover_url'),
		backdropUrl: str('backdrop_url'),
		logoUrl: str('logo_url'),
		genres: list<string>('genres'),
		rating: num('rating'),
		ratingCount: num('rating_count'),
		runtime: num('runtime'),
		releaseDate: str('release_date'),
		releaseDates:
			d.release_dates && typeof d.release_dates === 'object'
				? (d.release_dates as Partial<ReleaseDates>)
				: null,
		// A film's status only says whether it is out, which its date says better.
		status: showStatusLabel(str('status')?.toLowerCase()) ?? null,
		network: str('network'),
		contentRating: str('content_rating'),
		identifiers: Object.fromEntries(
			Object.entries(ids).filter((e): e is [string, string] => typeof e[1] === 'string')
		),
		cast: list<DiscoverCast>('cast'),
		seasons: list<DiscoverSeason>('seasons'),
		authors: list<string>('authors'),
		publisher: str('publisher'),
		pageCount: num('page_count'),
		isbn: str('isbn')
	};
}

/** Everything someone has been in, for a person the library may not have. */
export const castHref = (provider: string, c: DiscoverCast): string | undefined =>
	provider === 'tmdb' && c.external_id
		? route('/discover/person/tmdb/[id]', { id: c.external_id })
		: undefined;

const seasonOrder = (n: number) => (n === 0 ? Number.MAX_SAFE_INTEGER : n);

/** Real seasons in order, specials last. */
export function listedSeasons(seasons: DiscoverSeason[]): DiscoverSeason[] {
	return [...seasons].sort((a, b) => seasonOrder(a.season_number) - seasonOrder(b.season_number));
}

export function seasonLabel(s: Pick<DiscoverSeason, 'season_number'>): string {
	return s.season_number === 0 ? 'Specials' : `Season ${s.season_number}`;
}

const PAGES = { movie: '/movies/[id]', tv: '/tv/[id]', book: '/books/[id]' } as const;

const hasPage = (mediaType: string): mediaType is keyof typeof PAGES => mediaType in PAGES;

export function libraryHref(mediaType: string, id: string): string | null {
	return hasPage(mediaType) ? route(PAGES[mediaType], { id }) : null;
}

/** What creating a show or movie from this page sends, as web v1's autoCreateFor. */
export function showSpec(t: DiscoverTitle) {
	return {
		title: t.title,
		year: t.year ?? undefined,
		identifiers: t.identifiers,
		description: t.description ?? undefined,
		poster_url: t.posterUrl ?? undefined,
		backdrop_url: t.backdropUrl ?? undefined,
		genres: t.genres.length ? t.genres : undefined,
		rating: t.rating ?? undefined,
		rating_count: t.ratingCount ?? undefined,
		runtime: t.runtime ?? undefined,
		network: t.network ?? undefined
	};
}

/** Adds the title as wanted; resolves to its new library page. */
export async function wantTitle(mediaType: 'movie' | 'tv', t: DiscoverTitle): Promise<string> {
	if (mediaType === 'movie') {
		const { id } = await createMovie({
			title: t.title,
			year: t.year,
			description: t.description,
			poster_url: t.posterUrl,
			backdrop_url: t.backdropUrl,
			identifiers: t.identifiers,
			genres: t.genres,
			rating: t.rating,
			rating_count: t.ratingCount,
			runtime: t.runtime
		});
		await wantMovie(id);
		return route('/movies/[id]', { id });
	}
	const { id } = await createTvShow({
		title: t.title,
		year: t.year,
		description: t.description,
		poster_url: t.posterUrl,
		backdrop_url: t.backdropUrl,
		identifiers: t.identifiers,
		genres: t.genres,
		network: t.network
	});
	await setTvShowAutoWant(id, 'all');
	return route('/tv/[id]', { id });
}

/** On the caller's watchlist, in the library but not wanted. */
export async function watchlistTitle(
	mediaType: 'movie' | 'tv',
	provider: string,
	providerId: string,
	t: DiscoverTitle
): Promise<string> {
	const r = await addDiscoverToWatchlist({
		...showSpec(t),
		media_type: mediaType,
		provider,
		provider_id: providerId
	});
	return r.media_type === 'show'
		? route('/tv/[id]', { id: r.media_id })
		: route('/movies/[id]', { id: r.media_id });
}

export async function wantEpisode(
	provider: string,
	providerId: string,
	t: DiscoverTitle,
	season: number,
	episode: number
): Promise<{ href: string; episodeId: string }> {
	const r = await wantDiscoverEpisode({
		...showSpec(t),
		provider,
		provider_id: providerId,
		season_number: season,
		episode_number: episode
	});
	return { href: route('/tv/[id]', { id: r.show_id }), episodeId: r.episode_id };
}

export async function wantSeason(
	provider: string,
	providerId: string,
	t: DiscoverTitle,
	season: number
) {
	const r = await wantDiscoverSeason({
		...showSpec(t),
		provider,
		provider_id: providerId,
		season_number: season
	});
	return { href: route('/tv/[id]', { id: r.show_id }), result: r };
}

export function seasonWantMessage(
	label: string,
	r: { newly_wanted: number; already_have: number; already_wanted: number }
): string {
	if (!r.newly_wanted)
		return `Nothing new to want in ${label}: ${r.already_have} in your library, ${r.already_wanted} already wanted`;
	return `Wanted ${r.newly_wanted} episode${r.newly_wanted === 1 ? '' : 's'} of ${label}`;
}

/** A title on its Discover page. */
export interface Listed {
	kind: 'movie' | 'tv' | 'book';
	provider: string;
	providerId: string;
	title: DiscoverTitle;
}

/** Gives the title a place in the library, wanting nothing, for what can only be done to one that
 *  has a place. */
const addFirst = ({ kind, provider, providerId, title }: Listed, seasons: number[] = []) =>
	addDiscoverTitle({
		...showSpec(title),
		...(kind === 'book' && {
			authors: title.authors,
			publisher: title.publisher ?? undefined,
			page_count: title.pageCount ?? undefined
		}),
		media_type: kind,
		provider,
		provider_id: providerId,
		seasons
	});

const pageOf = (kind: Listed['kind'], id: string, query?: Record<string, string>) =>
	route(PAGES[kind], { id }, query);

const nowWatched = () => ({
	watched: true,
	watched_at: new Date().toISOString(),
	position_seconds: null
});

/* Each of these resolves to the library page that shows what it did. */

export async function manageTitle(t: Listed): Promise<string> {
	return pageOf(t.kind, (await addFirst(t)).media_id, { tab: 'manage' });
}

export async function watchedTitle(t: Listed): Promise<string> {
	const seasons = listedSeasons(t.title.seasons).map((s) => s.season_number);
	const { media_id: id } = await addFirst(t, t.kind === 'tv' ? seasons : []);
	if (t.kind === 'tv') await bulkUpdateShowWatchState(id, true);
	else await updateMovieWatchState(id, nowWatched());
	return pageOf(t.kind, id);
}

export async function rateTitle(t: Listed, stars: number): Promise<string> {
	const { media_id: id } = await addFirst(t);
	if (t.kind === 'tv') await updateTvShowRating(id, stars);
	else if (t.kind === 'book') await updateReadingData(id, { rating: stars });
	else await updateMovieWatchState(id, { rating: stars });
	return pageOf(t.kind, id);
}

async function withBook(t: Listed, act: (id: string) => Promise<unknown>): Promise<string> {
	const { media_id: id } = await addFirst(t);
	await act(id);
	return pageOf('book', id);
}

export const wantBookTitle = (t: Listed) => withBook(t, wantBook);

export const finishedBook = (t: Listed) =>
	withBook(t, (id) => updateReadingData(id, { status: 'finished' }));

export const shelvedBook = (t: Listed, shelfId: string) =>
	withBook(t, (id) => addToShelf(shelfId, [id]));

async function addSeason(t: Listed, number: number) {
	const { media_id, seasons } = await addFirst(t, [number]);
	return { season: seasons[0], href: pageOf('tv', media_id, { season: String(number) }) };
}

export async function watchedSeason(t: Listed, number: number): Promise<string> {
	const { season, href } = await addSeason(t, number);
	await bulkUpdateSeasonWatchState(season.season_id, true);
	return href;
}

export async function manageSeason(t: Listed, number: number): Promise<string> {
	const { season } = await addSeason(t, number);
	return route('/tv/seasons/[id]', { id: season.season_id }, { tab: 'manage' });
}

export async function watchedEpisode(t: Listed, number: number, episode: number): Promise<string> {
	const { season, href } = await addSeason(t, number);
	const added = season.episodes.find((e) => e.episode_number === episode);
	if (!added) throw new Error('The episode is no longer listed');
	await updateEpisodeWatchState(added.episode_id, nowWatched());
	return href;
}
