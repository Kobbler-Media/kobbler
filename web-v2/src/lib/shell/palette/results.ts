import { link, route } from '#lib/shell/link.js';
import { isActivelyWanted } from '#lib/media/status.js';
import type { SearchHit, SettingHit, UnifiedSearchResponse } from '#lib/api/search.js';
import { settingHref, settingPlace } from '#lib/settings/places.js';
import { MEMBER, pageHref, type Access } from './pages.js';
import { scopeDef, type HitType, type LibraryScope } from './scopes.js';

export interface ResultItem {
	key: string;
	kind: string;
	title: string;
	detail?: string;
	thumb?: string | null;
	round?: boolean;
	/** Channel logos are shown whole instead of cropped to a poster. */
	logo?: boolean;
	href: string;
	status?: 'library' | 'wanted';
	/** A title from a provider that can be added from its row. */
	want?: Wantable;
}

export interface Wantable {
	kind: 'movie' | 'tv' | 'book';
	provider: string;
	id: string;
	/** The library can know a title without having or wanting it. */
	libraryId?: string | null;
}

/** Only a live request counts as wanted: `pending` and `skipped` rows were merely seen somewhere. */
export function ownStatus(inLibrary?: boolean | null, want?: string | null): ResultItem['status'] {
	if (inLibrary) return 'library';
	if (isActivelyWanted(want)) return 'wanted';
}

const books = (n: number) => `${n} ${n === 1 ? 'book' : 'books'}`;

export function toItem(h: SearchHit, access: Access = MEMBER, listen = false): ResultItem | null {
	const key = `${h.type}:${'id' in h ? h.id : ''}`;
	switch (h.type) {
		case 'movie':
			return {
				key,
				kind: 'Movie',
				title: h.title,
				detail: h.year?.toString(),
				thumb: h.poster_url,
				href: route('/movies/[id]', { id: h.id }),
				status: ownStatus(h.is_in_library, h.want_status)
			};
		case 'tv_show':
			return {
				key,
				kind: 'TV series',
				title: h.title,
				detail: [h.year, h.network].filter(Boolean).join(' · '),
				thumb: h.poster_url,
				href: route('/tv/[id]', { id: h.id })
			};
		case 'tv_season':
			return {
				key,
				kind: 'Season',
				title: h.display_title,
				detail: h.show_title,
				thumb: h.poster_url,
				href: route('/tv/seasons/[id]', { id: h.id })
			};
		case 'tv_episode':
			return {
				key,
				kind: 'Episode',
				title: h.episode_title ?? h.display_title,
				detail: `${h.show_title} · ${h.episode_code}`,
				thumb: h.still_url,
				href: route('/tv/episodes/[id]', { id: h.id }),
				status: ownStatus(h.is_in_library, h.want_status)
			};
		case 'book': {
			const audio = h.has_audiobook && (listen || !h.has_ebook);
			return {
				key,
				kind: audio ? 'Audiobook' : 'Book',
				title: h.title,
				detail: h.authors.join(', '),
				thumb: h.cover_url,
				href: audio ? route('/audiobooks/[id]', { id: h.id }) : route('/books/[id]', { id: h.id }),
				status: ownStatus(h.is_in_library, h.want_status)
			};
		}
		case 'author':
			return {
				key,
				kind: 'Author',
				title: h.name,
				detail: books(h.book_count),
				thumb: h.image_url,
				round: true,
				href: route('/authors/[id]', { id: h.id })
			};
		case 'series':
			return {
				key,
				kind: 'Series',
				title: h.name,
				detail: books(h.book_count),
				href: route('/series/[id]', { id: h.id })
			};
		case 'person': {
			const n = h.movie_count + h.tv_show_count;
			return {
				key,
				kind: 'Person',
				title: h.name,
				detail: n ? `${n} in library` : undefined,
				thumb: h.image_url,
				round: true,
				href: route('/people/[id]', { id: h.id })
			};
		}
		case 'transcript':
			return {
				key,
				kind: 'Passage',
				title: h.text,
				detail: [h.book_title, h.chapter_title].filter(Boolean).join(' · '),
				thumb: `/api/v1/library/books/${h.book_id}/cover`,
				href:
					h.source_type === 'audio'
						? route('/audiobooks/[id]', { id: h.book_id }) +
							(h.start_seconds != null ? `?file=${h.file_id}&t=${Math.floor(h.start_seconds)}` : '')
						: route('/books/[id]/read', { id: h.book_id }) +
							(h.cfi ? `?cfi=${encodeURIComponent(h.cfi)}` : '')
			};
		case 'livetv_channel':
			return {
				key,
				kind: 'Channel',
				title: h.name,
				detail: h.network ?? undefined,
				thumb: h.logo_url,
				logo: true,
				href: link('/livetv') + `?channel=${h.id}`
			};
		case 'livetv_guide':
			return {
				key,
				kind: h.is_now ? 'On now' : 'Programme',
				title: h.title,
				detail: h.channel_name,
				thumb: h.image_url,
				href: link('/livetv') + `?channel=${h.channel_id}`
			};
		case 'iptv_channel':
			return {
				key,
				kind: 'IPTV',
				title: h.name,
				detail: h.group_name ?? undefined,
				thumb: h.icon_url,
				logo: true,
				href: route('/livetv/iptv/[id]', { id: h.id })
			};
		case 'iptv_epg':
			return {
				key,
				kind: h.is_live ? 'On now' : 'Programme',
				title: h.title,
				detail: h.channel_name,
				thumb: h.channel_icon_url,
				logo: true,
				href: route('/livetv/iptv/[id]', { id: h.channel_id })
			};
		case 'page': {
			const href = pageHref(h.path, h.label, access);
			return href ? { key, kind: 'Page', title: h.label, href } : null;
		}
		default:
			return null;
	}
}

/** The server already left out what this profile may not open. */
export function settingItem(h: SettingHit): ResultItem {
	return {
		key: `setting:${h.id}`,
		kind: h.kind === 'field' ? 'Setting' : 'Settings',
		title: h.label,
		detail: settingPlace(h),
		href: settingHref(h)
	};
}

export interface ResultSection {
	scope: LibraryScope;
	label: string;
	items: ResultItem[];
	/** There is more to see than `items`. */
	more: boolean;
	total: number | null;
}

const ORDER: LibraryScope[] = ['movies', 'tv', 'books', 'audiobooks', 'people', 'live', 'settings'];
const HEADING: Partial<Record<LibraryScope, string>> = {
	tv: 'TV shows',
	settings: 'Settings and pages'
};

const audioOnly = (h: SearchHit) => h.type === 'book' && h.has_audiobook && !h.has_ebook;

/** Where a hit is listed in an "All" search; a book with both formats is listed once, under Books. */
function homeScope(type: HitType, hit: SearchHit): LibraryScope | undefined {
	if (audioOnly(hit)) return 'audiobooks';
	return ORDER.find((s) => s !== 'audiobooks' && scopeDef(s).types?.includes(type));
}

function inScope(h: SearchHit, scope: LibraryScope): boolean {
	if (!scopeDef(scope).types?.includes(h.type)) return false;
	if (h.type !== 'book') return true;
	return scope === 'audiobooks' ? h.has_audiobook : !audioOnly(h);
}

const fold = (s: string) =>
	s
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();

/** Whether a title really is what was typed, rather than a typo-tolerant or cast-list match. */
export function titleMatches(title: string, q: string): boolean {
	const want = fold(q);
	return !!want && ` ${fold(title)}`.includes(` ${want}`);
}

const hitsOf = (res: UnifiedSearchResponse | null) =>
	res ? [...res.top_hits, ...res.remaining] : [];

/** Several web v1 pages land on the same page here, so rows are unique by where they go. */
function unique(items: (ResultItem | null)[]): ResultItem[] {
	const seen = new Set<string>();
	return items.filter((i): i is ResultItem => {
		if (!i || seen.has(i.href)) return false;
		seen.add(i.href);
		return true;
	});
}

export interface ShapeOptions {
	q: string;
	access?: Access;
	settings?: SettingHit[];
	perSection?: number;
}

/** An "All" search: one section per kind, the ones whose titles match first, otherwise movies, shows, books. */
export function sections(
	res: UnifiedSearchResponse | null,
	{ q, access = MEMBER, settings = [], perSection = 4 }: ShapeOptions
): ResultSection[] {
	const bucket = new Map<LibraryScope, (ResultItem | null)[]>(ORDER.map((s) => [s, []]));
	const hits = hitsOf(res);
	const shows = new Set(hits.filter((h) => h.type === 'tv_show').map((h) => h.id));
	for (const h of hits) {
		// Every season and episode carries its show's name, so a show that is listed stands for them.
		if ((h.type === 'tv_season' || h.type === 'tv_episode') && shows.has(h.show_id)) continue;
		const s = homeScope(h.type, h);
		if (s) bucket.get(s)!.push(toItem(h, access));
	}
	bucket.get('settings')!.unshift(...settings.map(settingItem));
	const out = ORDER.map((scope) => {
		const items = unique(bucket.get(scope)!);
		return {
			scope,
			label: HEADING[scope] ?? scopeDef(scope).label,
			items: items.slice(0, perSection),
			more: items.length > perSection || hasMore(res, scope),
			total: totalIn(res, scope)
		};
	}).filter((s) => s.items.length);
	const strong = (s: ResultSection) => s.items.some((i) => titleMatches(i.title, q));
	return [...out.filter(strong), ...out.filter((s) => !strong(s))];
}

/** The best title from each section whose titles match, so a film, its show and its book are all in
 *  reach without scrolling. Nothing is listed twice; one kind alone needs no summary. */
export function topOfEach(
	all: ResultSection[],
	q: string
): { top: ResultItem[]; rest: ResultSection[] } {
	const best = new Map<ResultSection, ResultItem>();
	for (const s of all) {
		const match = s.items.filter((i) => titleMatches(i.title, q));
		const pick = match.find((i) => fold(i.title) === fold(q)) ?? match[0];
		if (pick) best.set(s, pick);
	}
	if (best.size < 2) return { top: [], rest: all };
	return {
		top: [...best.values()],
		rest: all
			.map((s) => ({ ...s, items: s.items.filter((i) => i !== best.get(s)) }))
			.filter((s) => s.items.length)
	};
}

/** Everything found in one scope, best first. */
export function scoped(
	res: UnifiedSearchResponse | null,
	scope: LibraryScope,
	{ access = MEMBER, settings = [] }: Omit<ShapeOptions, 'q'> = {}
): ResultItem[] {
	const found = hitsOf(res)
		.filter((h) => inScope(h, scope))
		.map((h) => toItem(h, access, scope === 'audiobooks'));
	return unique([...(scope === 'settings' ? settings.map(settingItem) : []), ...found]);
}

/** Whether the server holds hits in this scope beyond the ones loaded. */
export function hasMore(res: UnifiedSearchResponse | null, scope: LibraryScope): boolean {
	return !!res?.has_more?.some((t) => scopeDef(scope).types?.includes(t));
}

/** How many matches a scope has. Settings have their own index, which doesn't say. */
export function totalIn(res: UnifiedSearchResponse | null, scope: LibraryScope): number | null {
	const totals = res?.totals ?? {};
	if (scope === 'settings') return null;
	if (scope === 'audiobooks') return totals.audiobook ?? null;
	const all = (scopeDef(scope).types ?? []).reduce((n, t) => n + (totals[t] ?? 0), 0);
	return all - (scope === 'books' ? (totals.audiobook_only ?? 0) : 0) || null;
}

/** Adds the next page after the hits already loaded. */
export function appendPage(
	have: UnifiedSearchResponse,
	page: UnifiedSearchResponse
): UnifiedSearchResponse {
	return { ...page, top_hits: have.top_hits, remaining: [...have.remaining, ...hitsOf(page)] };
}
