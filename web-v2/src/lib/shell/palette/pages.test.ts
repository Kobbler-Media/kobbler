import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));

const { pageHref } = await import('./pages.js');

const member = { canManage: false, isAdmin: false, isKids: false };
const kids = { ...member, isKids: true };
const contributor = { ...member, canManage: true };
const admin = { ...contributor, isAdmin: true };

describe('pageHref', () => {
	it.each([
		['/', member, '/'],
		['/dashboard', member, '/'],
		['/calendar', member, '/calendar'],
		['/movies', member, '/movies'],
		['/profile', member, '/profile'],
		['/livetv/guide', member, '/livetv'],
		['/iptv/channels', member, '/livetv?source=iptv'],
		['/iptv/recordings', member, '/livetv/recordings'],
		['/livetv/channels', member, null],
		['/livetv/channels', contributor, '/livetv/channels'],
		['/downloads', member, null],
		['/downloads', contributor, '/manage/downloads'],
		['/ingest-queue', member, null],
		['/ingest-queue', contributor, '/manage/sort'],
		['/ingest-queue', admin, '/manage/sort'],
		['/library', member, '/books'],
		['/library?ownership=wanted', contributor, '/manage/wanted?kind=book'],
		['/library?ownership=wanted', member, '/books?filter=wanted'],
		['/jobs', contributor, '/manage/activity'],
		['/jobs', member, '/manage/activity'],
		['/jobs', kids, null],
		['/activity', member, '/manage/activity?tab=log'],
		['/activity', kids, null],
		['/chat-logs', contributor, null],
		['/chat-logs', admin, '/manage/activity?tab=chat'],
		['/proxy-logs', contributor, null],
		['/proxy-logs', admin, '/manage/health?tab=proxy'],
		['/settings/general', contributor, null],
		['/settings/general', admin, '/settings/server'],
		['/settings/voice', member, '/profile/voices'],
		['/settings/voice', admin, '/profile/voices'],
		['/settings/chat-memory', member, '/profile/memory'],
		['/settings/sessions', member, '/profile/devices'],
		['/settings/watch-history', member, '/profile/history'],
		['/settings/stremio-history', member, '/profile/history'],
		['/settings/devices', member, '/profile/readers'],
		['/settings/devices', admin, '/settings/devices'],
		['/settings/diagnostics', contributor, null],
		['/settings/diagnostics', admin, '/manage/health?tab=playback'],
		['/profile', kids, null],
		['/nowhere', admin, null]
	] as const)('%s for %o', (path, access, want) => {
		expect(pageHref(path, access)).toBe(want);
	});
});
