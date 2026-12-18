import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));

const { legacyTarget } = await import('./legacy.js');

// Links the server sends out (chat, Discord, Google Chat, push) and old bookmarks use web v1's paths.
describe('legacyTarget', () => {
	it.each([
		['/library/books/b1', '', '/books/b1'],
		['/library/books/b1/read', '', '/books/b1/read'],
		['/library/books/b1/listen', '', '/audiobooks/b1'],
		['/library/books/b1/cast', '', '/audiobooks/b1/cast'],
		['/ingest-queue/i1', '', '/manage/sort/sent-in'],
		['/ingest-queue', '', '/manage/sort'],
		['/iptv/c1', '', '/livetv/iptv/c1'],
		['/iptv/guide', '', '/livetv'],
		['/livetv/scheduled', '', '/livetv/recordings/scheduled'],
		['/livetv/series-rules', '', '/livetv/recordings/rules'],
		['/dashboard', '', '/'],
		['/downloads', '', '/manage/downloads'],
		['/jobs', '', '/manage/activity'],
		['/proxy-logs', '', '/manage/health'],
		['/settings/watch-history', '', '/profile/history'],
		['/settings/media-roots', '', '/settings'],
		['/library/books/b1', '?t=3', '/books/b1?t=3']
	])('%s%s -> %s', (path, search, out) => {
		expect(legacyTarget(path, search)).toBe(out);
	});

	it('leaves paths web v1 never had alone', () => {
		expect(legacyTarget('/nonsense', '')).toBeNull();
		expect(legacyTarget('/movies/m1/extra', '')).toBeNull();
	});
});
