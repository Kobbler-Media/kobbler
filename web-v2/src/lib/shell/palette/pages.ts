import { link, type StaticRoute } from '#lib/shell/link.js';

export interface Access {
	canManage: boolean;
	isAdmin: boolean;
}

export const MEMBER: Access = { canManage: false, isAdmin: false };

type Gate = 'all' | 'manage' | 'admin';

// The search index lists web v1's pages; each maps to where it lives here and who may open it.
const PAGES: Record<string, [StaticRoute, Gate, query?: Record<string, string>]> = {
	'/': ['/', 'all'],
	'/dashboard': ['/', 'all'],
	'/library': ['/books', 'all'],
	'/movies': ['/movies', 'all'],
	'/tv': ['/tv', 'all'],
	'/series': ['/series', 'all'],
	'/authors': ['/authors', 'all'],
	'/people': ['/people', 'all'],
	'/shelves': ['/shelves', 'all'],
	'/sports': ['/sports', 'all'],
	'/calendar': ['/calendar', 'all'],
	'/notifications': ['/notifications', 'all'],
	'/profile': ['/profile', 'all'],
	'/livetv': ['/livetv', 'all'],
	'/livetv/guide': ['/livetv', 'all'],
	'/livetv/recordings': ['/livetv/recordings', 'all'],
	'/livetv/scheduled': ['/livetv/recordings/scheduled', 'all'],
	'/livetv/series-rules': ['/livetv/recordings/rules', 'all'],
	'/iptv/guide': ['/livetv', 'all', { source: 'iptv', view: 'guide' }],
	'/iptv': ['/livetv', 'all', { source: 'iptv' }],
	'/iptv/channels': ['/livetv', 'all', { source: 'iptv', view: 'now' }],
	'/iptv/recordings': ['/livetv/recordings', 'all'],
	'/livetv/channels': ['/livetv/channels', 'manage'],
	'/downloads': ['/manage/downloads', 'manage'],
	'/ingest-queue': ['/manage/sort', 'manage'],
	'/library?ownership=wanted': ['/manage/wanted', 'manage'],
	'/activity': ['/manage/activity', 'manage'],
	'/jobs': ['/manage/activity', 'manage'],
	'/chat-logs': ['/manage/activity', 'manage'],
	'/proxy-logs': ['/manage/health', 'admin'],
	'/settings/diagnostics': ['/manage/health', 'admin']
};

function allowed(gate: Gate, a: Access): boolean {
	return gate === 'all' || (gate === 'manage' ? a.canManage : a.isAdmin);
}

// v1 kept these per-person pages under Settings; here they are on the profile.
const PERSONAL: Record<string, StaticRoute> = {
	'/settings/voice': '/profile/voices',
	'/settings/chat-memory': '/profile/memory',
	'/settings/sessions': '/profile/devices',
	'/settings/watch-history': '/profile/history',
	'/settings/stremio-history': '/profile/history'
};

/** The page here that stands in for a web v1 page, whoever may open it. */
export function v1PageRoute(path: string): StaticRoute | null {
	if (PERSONAL[path]) return PERSONAL[path];
	if (PAGES[path]) return PAGES[path][0];
	return path.startsWith('/settings/') ? '/settings' : null;
}

/** Where a search page hit opens, or null when this profile can't open it here. */
export function pageHref(path: string, label: string, access: Access): string | null {
	if (PERSONAL[path]) return link(PERSONAL[path]);
	if (path === '/settings/devices' && !access.isAdmin) return link('/profile/readers');
	const hit = PAGES[path];
	if (!hit && path.startsWith('/settings/'))
		return access.isAdmin ? link('/settings', { find: label }) : null;
	return hit && allowed(hit[1], access) ? link(hit[0], hit[2]) : null;
}
