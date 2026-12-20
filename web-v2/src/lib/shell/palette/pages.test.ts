import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({ resolve: (id: string) => id }));

const { pageHref } = await import('./pages.js');

const member = { canManage: false, isAdmin: false };
const contributor = { canManage: true, isAdmin: false };
const admin = { canManage: true, isAdmin: true };

describe('pageHref', () => {
	it.each([
		['/', member, '/'],
		['/dashboard', member, '/'],
		['/calendar', member, '/calendar'],
		['/movies', member, '/movies'],
		['/profile', member, '/profile'],
		['/livetv/guide', member, '/livetv'],
		['/iptv/channels', member, '/livetv?source=iptv&view=now'],
		['/iptv/recordings', member, '/livetv/recordings'],
		['/livetv/channels', member, null],
		['/livetv/channels', contributor, '/livetv/channels'],
		['/downloads', member, null],
		['/downloads', contributor, '/manage/downloads'],
		['/ingest-queue', member, null],
		['/ingest-queue', contributor, '/manage/sort'],
		['/ingest-queue', admin, '/manage/sort'],
		['/library?ownership=wanted', contributor, '/manage/wanted'],
		['/jobs', contributor, '/manage/activity'],
		['/proxy-logs', contributor, null],
		['/proxy-logs', admin, '/manage/health'],
		['/settings/general', contributor, null],
		['/settings/general', admin, '/settings?find=Voice'],
		['/settings/voice', member, '/profile/voices'],
		['/settings/voice', admin, '/profile/voices'],
		['/settings/chat-memory', member, '/profile/memory'],
		['/settings/sessions', member, '/profile/devices'],
		['/settings/watch-history', member, '/profile/history'],
		['/settings/stremio-history', member, '/profile/history'],
		['/settings/devices', member, '/profile/readers'],
		['/settings/devices', admin, '/settings?find=Voice'],
		['/settings/diagnostics', contributor, null],
		['/settings/diagnostics', admin, '/manage/health'],
		['/nowhere', admin, null]
	] as const)('%s for %o', (path, access, want) => {
		expect(pageHref(path, 'Voice', access)).toBe(want);
	});
});
