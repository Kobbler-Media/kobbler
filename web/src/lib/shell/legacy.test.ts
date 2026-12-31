import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));

const { legacyTarget, mayHaveMoved } = await import('./legacy.js');
const { GROUPS } = await import('#lib/settings/groups.js');

const admin = { canManage: true, isAdmin: true, isKids: false };
const member = { canManage: false, isAdmin: false, isKids: false };

/** Every page web v1 had, with where it opens for an admin and for a member; null stays put. */
const V1: [url: string, admin: string | null, member?: string | null][] = [
	['/', null],
	['/?q=dune&type=movies', '/?search=dune&in=find'],
	['/dashboard', '/'],
	['/discover', null],
	['/discover/movie/tmdb/1', null],
	['/discover/tv/tmdb/1?season=2', null],

	['/library', null],
	['/library?q=dune', '/books?q=dune'],
	['/library?book=b1', '/books/b1'],
	['/library?ownership=wanted', '/manage/wanted?kind=book', '/books?filter=wanted'],
	['/library?ownership=orphaned', '/books?where=orphaned'],
	['/library?filter=synced', '/books?where=synced'],
	['/library?filter=pending', '/books?where=pending'],
	['/library?filter=all&around=b1', '/books'],
	['/library/books/b1', '/books/b1'],
	['/library/books/b1?t=3', '/books/b1?t=3'],
	['/library/books/b1/cast', '/audiobooks/b1/cast'],
	['/library/books/b1/listen', '/audiobooks/b1'],
	['/library/books/b1/read', '/books/b1/read'],
	['/library/books/b1/read?format=epub', '/books/b1/read?format=epub'],
	['/authors', null],
	['/authors?selected=a1', '/authors/a1'],
	['/authors/a1', null],
	['/series', null],
	['/series?selected=s1', '/series/s1'],
	['/series/s1', null],
	['/shelves', null],
	['/shelves?selected=s1', '/shelves/s1'],
	['/movies', null],
	['/movies/m1', null],
	['/tv', null],
	['/tv?filter=returning', null],
	['/tv?filter=wanting', '/tv?filter=wanted'],
	['/tv/t1', null],
	['/tv/seasons/s1', null],
	['/tv/episodes/e1', null],
	['/sports', null],
	['/sports/l1', null],
	['/sports/seasons/s1', null],
	['/sports/events/e1', null],
	['/people', null],
	['/people/p1', null],
	['/calendar', null],

	['/livetv', null],
	['/livetv/guide', '/livetv'],
	['/livetv/channels', null],
	['/livetv/on-now', '/livetv'],
	['/livetv/recordings', null],
	['/livetv/scheduled', '/livetv/recordings/scheduled'],
	['/livetv/series-rules', '/livetv/recordings/rules'],
	['/livetv/series-rules?rule=r1', '/livetv/recordings/rules'],
	['/iptv', '/livetv?source=iptv'],
	['/iptv/channels', '/livetv?source=iptv'],
	['/iptv/guide', '/livetv?source=iptv&view=guide'],
	['/iptv/recordings', '/livetv/recordings'],
	['/iptv/recordings?status=failed', '/livetv/recordings'],
	['/iptv/c1', '/livetv/iptv/c1'],
	['/iptv/c1?source=s1', '/play/channel/c1?source=iptv&stream=s1'],
	['/iptv/c1?catchup=p1', '/play/channel/c1?source=iptv&catchup=p1'],

	['/downloads', '/manage/downloads'],
	['/downloads?filter=failed', '/manage/downloads?tab=failed'],
	['/downloads?filter=active', '/manage/downloads'],
	['/ingest-queue', '/manage/sort'],
	['/ingest-queue?item=i1', '/manage/sort/sent-in?item=i1'],
	['/ingest-queue/i1', '/manage/sort/sent-in?item=i1'],
	['/jobs', '/manage/activity'],
	['/jobs?status=failed&routine=1&page=2', '/manage/activity?status=failed&routine=1'],
	['/activity', '/manage/activity?tab=log'],
	['/chat-logs', '/manage/activity?tab=chat'],
	[
		'/chat-logs?user_id=u1&status=failed&q=x',
		'/manage/activity?tab=chat&status=failed&q=x&user=u1'
	],
	['/proxy-logs', '/manage/health?tab=proxy'],
	['/proxy-logs?path=sync&method=GET&severity=error', '/manage/health?tab=proxy&q=GET+error+sync'],
	['/dev-tools', '/manage/health'],
	['/notifications', null],
	['/profile', null],

	['/devices', '/settings/devices', '/profile/readers'],
	['/settings', null],
	['/settings/audio', null],
	['/settings/backup', '/settings/server/backup'],
	['/settings/cast', '/settings/playback/cast'],
	['/settings/chat-identities', '/settings/notifications/identities'],
	['/settings/chat-memory', '/profile/memory'],
	['/settings/devices', null, '/profile/readers'],
	['/settings/diagnostics', '/manage/health?tab=playback'],
	['/settings/discover', '/settings/library/discoverServices'],
	['/settings/general', '/settings/server'],
	['/settings/integrations', '/settings/downloads/plex', '/profile/trackers'],
	['/settings/iptv', '/settings/livetv/iptvSources'],
	['/settings/jobs', '/settings/server/jobs'],
	['/settings/kobo', '/settings/devices/kobo'],
	['/settings/livetv', null],
	['/settings/media-roots', '/settings/library/roots'],
	['/settings/metadata', '/settings/library/metadata'],
	['/settings/migration', '/settings/downloads/migration'],
	['/settings/notifications', null, '/profile/notifications'],
	['/settings/obtain', '/settings/downloads'],
	['/settings/processing', '/settings/library/analysis'],
	['/settings/search', null],
	['/settings/sessions', '/profile/devices'],
	['/settings/streaming', '/settings/playback'],
	['/settings/stremio-history', '/profile/history'],
	['/settings/subtitles', '/settings/library/subtitles'],
	['/settings/tokens', '/settings/people/tokens'],
	['/settings/users', '/settings/people/users'],
	['/settings/voice', '/profile/voices'],
	['/settings/watch-history', '/profile/history']
];

const parts = (url: string): [string, string] => {
	const at = url.indexOf('?');
	return at < 0 ? [url, ''] : [url.slice(0, at), url.slice(at)];
};

describe('legacyTarget', () => {
	it.each(V1)('%s', (url, forAdmin, forMember = forAdmin) => {
		expect(legacyTarget(...parts(url), admin)).toBe(forAdmin);
		expect(legacyTarget(...parts(url), member)).toBe(forMember);
		expect(mayHaveMoved(...parts(url))).toBe(!!(forAdmin || forMember));
	});

	it('never sends a page it chose somewhere else again', () => {
		const chains = V1.flatMap(([, a, m = a]) => [[a, admin] as const, [m, member] as const]).filter(
			([to, who]) => to && legacyTarget(...parts(to), who)
		);
		expect(chains).toEqual([]);
	});

	it('only names settings that exist', () => {
		const places = V1.flatMap(([, to]) => (to?.startsWith('/settings/') ? [to] : []));
		const missing = places.filter((to) => {
			const [, , group, topic] = to.split('/');
			const g = GROUPS.find((x) => x.id === group);
			return !g || (topic && !g.sections.some((s) => s.id === topic));
		});
		expect(missing).toEqual([]);
	});

	it.each(['/nonsense', '/movies/m1/extra', '/library/books/b1/nope', '/settings/library/roots'])(
		'%s was never a v1 page',
		(path) => expect(legacyTarget(path, '', admin)).toBeNull()
	);

	it('takes a trailing slash', () => {
		expect(legacyTarget('/jobs/', '', admin)).toBe('/manage/activity');
	});
});
