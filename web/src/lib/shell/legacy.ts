import { watchChannelHref } from '#lib/livetv/links.js';
import { link, route, type StaticRoute } from './link.js';

export interface Access {
	canManage: boolean;
	isAdmin: boolean;
	isKids: boolean;
}

type Gate = 'all' | 'member' | 'manage' | 'admin';

/** Where a web v1 page lives here, and who may open it. */
export interface Place {
	gate: Gate;
	href: (q: URLSearchParams, a: Access) => string;
}

type Query = Record<string, string | undefined>;
type ItemRoute = '/authors/[id]' | '/series/[id]' | '/shelves/[id]';

const at = (to: StaticRoute, gate: Gate = 'all', query?: (q: URLSearchParams) => Query): Place => ({
	gate,
	href: (q) => link(to, query?.(q))
});

const pick = (q: URLSearchParams, ...names: string[]): Query =>
	Object.fromEntries(names.map((n) => [n, q.get(n) ?? undefined]));

/** v1 opened one of a list in a side panel, named in the query; here each has a page. */
const list = (to: StaticRoute, item: ItemRoute): Place => ({
	gate: 'all',
	href: (q) => {
		const id = q.get('selected');
		return id ? route(item, { id }) : link(to);
	}
});

const settingsHref = (group: string, topic?: string) =>
	topic
		? route('/settings/[group]/[topic]', { group, topic })
		: route('/settings/[group]', { group });

const setting = (group: string, topic?: string): Place => ({
	gate: 'admin',
	href: () => settingsHref(group, topic)
});

/** A page for the whole server, whose own part everyone else has on their profile. */
const settingOrOwn = (own: StaticRoute, group: string, topic?: string): Place => ({
	gate: 'member',
	href: (_, a) => (a.isAdmin ? settingsHref(group, topic) : link(own))
});

function booksHref(q: URLSearchParams, a: Access): string {
	const id = q.get('book');
	if (id) return route('/books/[id]', { id });
	const wanted = q.get('ownership') === 'wanted';
	if (wanted && a.canManage) return link('/manage/wanted', { kind: 'book' });
	const filter = q.get('filter') ?? '';
	const where =
		q.get('ownership') === 'orphaned'
			? 'orphaned'
			: ['synced', 'pending'].find((f) => f === filter);
	return link('/books', { ...pick(q, 'q'), filter: wanted ? 'wanted' : undefined, where });
}

const sentIn = (item: string) => link('/manage/sort/sent-in', { item });

const PLACES: Record<string, Place> = {
	'/': at('/', 'all', (q) => ({
		search: q.get('q') ?? undefined,
		in: q.has('q') ? 'find' : undefined
	})),
	'/dashboard': at('/'),
	'/discover': at('/discover', 'member'),
	'/library': { gate: 'all', href: booksHref },
	'/movies': at('/movies'),
	'/tv': at('/tv', 'all', (q) => ({
		filter: q.get('filter') === 'wanting' ? 'wanted' : undefined
	})),
	'/authors': list('/authors', '/authors/[id]'),
	'/series': list('/series', '/series/[id]'),
	'/shelves': list('/shelves', '/shelves/[id]'),
	'/people': at('/people'),
	'/sports': at('/sports'),
	'/calendar': at('/calendar'),
	'/notifications': at('/notifications'),
	'/profile': at('/profile', 'member'),

	'/livetv': at('/livetv'),
	'/livetv/guide': at('/livetv'),
	'/livetv/on-now': at('/livetv'),
	'/livetv/channels': at('/livetv/channels', 'manage'),
	'/livetv/recordings': at('/livetv/recordings'),
	'/livetv/scheduled': at('/livetv/recordings/scheduled'),
	'/livetv/series-rules': at('/livetv/recordings/rules'),
	'/iptv': at('/livetv', 'all', () => ({ source: 'iptv' })),
	'/iptv/channels': at('/livetv', 'all', () => ({ source: 'iptv' })),
	'/iptv/guide': at('/livetv', 'all', () => ({ source: 'iptv', view: 'guide' })),
	'/iptv/recordings': at('/livetv/recordings'),

	'/downloads': at('/manage/downloads', 'manage', (q) => ({
		tab: ['completed', 'failed'].find((t) => t === q.get('filter'))
	})),
	'/ingest-queue': {
		gate: 'manage',
		href: (q) => {
			const item = q.get('item');
			return item ? sentIn(item) : link('/manage/sort');
		}
	},
	'/jobs': at('/manage/activity', 'member', (q) => pick(q, 'status', 'routine')),
	'/activity': at('/manage/activity', 'member', () => ({ tab: 'log' })),
	'/chat-logs': at('/manage/activity', 'admin', (q) => ({
		tab: 'chat',
		...pick(q, 'transport', 'status', 'q'),
		user: q.get('user_id') ?? undefined
	})),
	'/proxy-logs': at('/manage/health', 'admin', (q) => ({
		tab: 'proxy',
		q: Object.values(pick(q, 'method', 'severity', 'path'))
			.filter(Boolean)
			.join(' ')
	})),
	'/dev-tools': at('/manage/health', 'admin'),

	'/devices': settingOrOwn('/profile/readers', 'devices'),
	'/settings/audio': setting('audio'),
	'/settings/backup': setting('server', 'backup'),
	'/settings/cast': setting('playback', 'cast'),
	'/settings/chat-identities': setting('notifications', 'identities'),
	'/settings/chat-memory': at('/profile/memory', 'member'),
	'/settings/devices': settingOrOwn('/profile/readers', 'devices'),
	'/settings/diagnostics': at('/manage/health', 'admin', () => ({ tab: 'playback' })),
	'/settings/discover': setting('library', 'discoverServices'),
	'/settings/general': setting('server'),
	'/settings/integrations': settingOrOwn('/profile/trackers', 'downloads', 'plex'),
	'/settings/iptv': setting('livetv', 'iptvSources'),
	'/settings/jobs': setting('server', 'jobs'),
	'/settings/kobo': setting('devices', 'kobo'),
	'/settings/livetv': setting('livetv'),
	'/settings/media-roots': setting('library', 'roots'),
	'/settings/metadata': setting('library', 'metadata'),
	'/settings/migration': setting('downloads', 'migration'),
	'/settings/notifications': settingOrOwn('/profile/notifications', 'notifications'),
	'/settings/obtain': setting('downloads'),
	'/settings/processing': setting('library', 'analysis'),
	'/settings/search': setting('search'),
	'/settings/sessions': at('/profile/devices', 'member'),
	'/settings/streaming': setting('playback'),
	'/settings/stremio-history': at('/profile/history', 'member'),
	'/settings/subtitles': setting('library', 'subtitles'),
	'/settings/tokens': setting('people', 'tokens'),
	'/settings/users': setting('people', 'users'),
	'/settings/voice': at('/profile/voices', 'member'),
	'/settings/watch-history': at('/profile/history', 'member')
};

export const v1Place = (path: string): Place | undefined => PLACES[path];

/** The page here for a v1 address with an id in it. */
function itemHref(path: string, search: string): string | null {
	const [, a, b, id, page, more] = path.split('/');
	if (a === 'ingest-queue' && b && !id) return sentIn(b);
	if (a === 'iptv' && b && !id) {
		const q = new URLSearchParams(search);
		const { source: stream, catchup } = pick(q, 'source', 'catchup');
		return stream || catchup
			? watchChannelHref('iptv', b, { stream, catchup })
			: route('/livetv/iptv/[id]', { id: b });
	}
	if (a !== 'library' || b !== 'books' || !id || more) return null;
	switch (page) {
		case undefined:
			return route('/books/[id]', { id }) + search;
		case 'read':
			return route('/books/[id]/read', { id }) + search;
		case 'listen':
			return route('/audiobooks/[id]', { id }) + search;
		case 'cast':
			return route('/audiobooks/[id]/cast', { id });
		default:
			return null;
	}
}

/** Where a web v1 address opens here, or null when it is not one or its page kept the address. */
export function legacyTarget(url: string, search: string, access: Access): string | null {
	const path = url.replace(/(.)\/$/, '$1');
	// The address of v1's book list is the library's front page here.
	if (path === '/library' && !search) return null;
	const place = v1Place(path);
	const to = place ? place.href(new URLSearchParams(search), access) : itemHref(path, search);
	return to === path ? null : to;
}

/** Whether an address may have moved, before it is known who is asking. */
export const mayHaveMoved = (path: string, search: string): boolean =>
	[true, false].some((all) =>
		legacyTarget(path, search, { canManage: all, isAdmin: all, isKids: false })
	);
