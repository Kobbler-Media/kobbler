import { link, route } from '#lib/shell/link.js';
import type { SearchHit, SettingHit, UnifiedSearchResponse } from '#lib/api/search.js';
import { settingHref, settingPlace } from '#lib/settings/search.js';
import { MEMBER, pageHref, type Access } from './pages.js';

export type Scope = 'all' | 'actions' | 'settings' | 'people' | 'ask';

export function parseQuery(raw: string): { scope: Scope; q: string } {
	const m = raw.match(/^\s*([>#@?])\s*/);
	if (!m) return { scope: 'all', q: raw.trim() };
	const scope = ({ '>': 'actions', '#': 'settings', '@': 'people', '?': 'ask' } as const)[
		m[1] as '>' | '#' | '@' | '?'
	];
	return { scope, q: raw.slice(m[0].length).trim() };
}

/** Sending a question clears the box, which drops a `?` prefix; the mode has to
 *  be pinned to Ask or the palette falls back to search and hides the answer. */
export function askFrom(raw: string): { q: string; mode: 'ask'; query: '' } {
	return { q: parseQuery(raw).q, mode: 'ask', query: '' };
}

export interface ResultItem {
	key: string;
	kind: string;
	title: string;
	detail?: string;
	thumb?: string | null;
	round?: boolean;
	href: string;
	status?: 'library' | 'wanted';
}

export interface ResultSection {
	key: string;
	label: string;
	items: ResultItem[];
	more: number;
}

const SECTIONS: { key: string; label: string; types: ItemType[] }[] = [
	{ key: 'video', label: 'Movies & TV', types: ['movie', 'tv_show', 'tv_season', 'tv_episode'] },
	{ key: 'books', label: 'Books', types: ['book', 'author', 'series', 'transcript'] },
	{ key: 'people', label: 'People', types: ['person'] },
	{
		key: 'live',
		label: 'Live TV',
		types: ['livetv_channel', 'livetv_guide', 'iptv_channel', 'iptv_epg']
	},
	{ key: 'settings', label: 'Settings and pages', types: ['setting', 'page', 'command'] }
];

type ItemType = SearchHit['type'] | 'setting';

const SCOPE_TYPES: Partial<Record<Scope, ItemType[]>> = {
	actions: ['page', 'command'],
	settings: ['setting'],
	people: ['person', 'author']
};

function status(inLib: boolean, want?: string): ResultItem['status'] {
	if (inLib) return 'library';
	if (want && want !== 'none' && want !== '') return 'wanted';
}

export function toItem(h: SearchHit, access: Access = MEMBER): ResultItem | null {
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
				status: status(h.is_in_library, h.want_status)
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
				status: status(h.is_in_library, h.want_status)
			};
		case 'book': {
			const audioOnly = h.has_audiobook && !h.has_ebook;
			return {
				key,
				kind: audioOnly ? 'Audiobook' : 'Book',
				title: h.title,
				detail: h.authors.join(', '),
				thumb: h.cover_url,
				href: audioOnly
					? route('/audiobooks/[id]', { id: h.id })
					: route('/books/[id]', { id: h.id }),
				status: status(h.is_in_library, h.want_status)
			};
		}
		case 'author':
			return {
				key,
				kind: 'Author',
				title: h.name,
				detail: `${h.book_count} books`,
				thumb: h.image_url,
				round: true,
				href: route('/authors/[id]', { id: h.id })
			};
		case 'series':
			return {
				key,
				kind: 'Series',
				title: h.name,
				detail: `${h.book_count} books`,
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
				href: route('/livetv/iptv/[id]', { id: h.id })
			};
		case 'iptv_epg':
			return {
				key,
				kind: h.is_live ? 'On now' : 'Programme',
				title: h.title,
				detail: h.channel_name,
				thumb: h.channel_icon_url,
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

export function shape(
	res: UnifiedSearchResponse,
	scope: Scope,
	access: Access = MEMBER,
	perSection = 3,
	settings: SettingHit[] = []
): { top: ResultItem[]; sections: ResultSection[] } {
	const allowed = SCOPE_TYPES[scope];
	const keep = (h: SearchHit) => !allowed || allowed.includes(h.type);
	const topHits =
		scope === 'all'
			? res.top_hits.filter((h) =>
					['movie', 'tv_show', 'book', 'person', 'author'].includes(h.type)
				)
			: [];

	// One top tile per family so "dune" offers the film and the book side by side.
	const family = (t: SearchHit['type']) =>
		t === 'movie' || t === 'tv_show' ? 'video' : t === 'author' ? 'person' : t;
	const seen = new Set<string>();
	const top: ResultItem[] = [];
	for (const h of topHits) {
		const f = family(h.type);
		if (seen.has(f) || top.length >= 3) continue;
		const item = toItem(h, access);
		if (item) {
			seen.add(f);
			top.push(item);
		}
	}
	const used = new Set(top.map((t) => t.key));
	const found = [...res.top_hits, ...res.remaining].filter(keep).map((h) => toItem(h, access));
	const wantSettings = !allowed || allowed.includes('setting');
	const rest = [...(wantSettings ? settings.map(settingItem) : []), ...found].filter(
		(i): i is ResultItem => !!i && !used.has(i.key)
	);
	const dedup = [...new Map(rest.map((i) => [i.key, i])).values()];

	const sections: ResultSection[] = [];
	for (const s of SECTIONS) {
		const items = dedup.filter((i) => s.types.some((t) => i.key.startsWith(t + ':')));
		if (items.length)
			sections.push({
				key: s.key,
				label: s.label,
				items: items.slice(0, perSection),
				more: Math.max(0, items.length - perSection)
			});
	}
	return { top, sections };
}
