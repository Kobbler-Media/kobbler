import { describe, expect, it, vi } from 'vitest';
import type { DiscoverResponse } from '#lib/api/discover.js';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));

const { comingUpAfter, firstSteps, homePage } = await import('./rows.js');
type LiveNow = NonNullable<Parameters<typeof homePage>[1]>;

const now = new Date('2026-12-24T20:00:00Z');
const at = (hours: number) => new Date(now.getTime() + hours * 3_600_000).toISOString();
const menu = (...ids: string[]) => ids.map((id) => ({ id, hidden: false }));

const book = (id: string) => ({ id, title: id, authors: 'A', cover_url: null, added_at: at(-1) });
const full: DiscoverResponse = {
	watch_next: [],
	recently_added: [
		{
			item_type: 'movie',
			id: 'm',
			title: 'Film',
			subtitle: '',
			image_url: null,
			backdrop_url: null,
			link: '/movies/m',
			added_at: at(-1),
			watched: false
		}
	],
	stremio_continue: [],
	for_you: [],
	sections: [],
	read_next: [
		{
			media_type: 'audiobook',
			media_id: 'r',
			title: 'Dune',
			subtitle: 'Frank Herbert',
			image_url: null,
			link: '/library/books/r',
			progress_percent: 40,
			position_seconds: null,
			duration_seconds: null,
			updated_at: at(-1)
		}
	],
	next_in_series: [
		{
			media_type: 'book',
			id: 'n',
			title: 'Next',
			series_name: 'Saga',
			series_index: 2,
			cover_url: null
		}
	],
	recent_ebooks: [book('e')],
	recent_audiobooks: [book('a')],
	recent_sports: [
		{
			show_id: 'l',
			show_title: 'League',
			show_poster_url: null,
			show_backdrop_url: null,
			season_identifier: '2026',
			episode_id: 'ev',
			episode_identifier: '1',
			episode_title: 'Final',
			added_at: at(-1),
			watched: false
		}
	]
};

const live: LiveNow = {
	onNow: null,
	events: [
		{
			key: 'k',
			title: 'A v B',
			sides: ['A', 'B'],
			competition: 'Cup',
			starts_at: at(-1),
			live: true,
			followed: true,
			channels: [{ id: 'c1', name: 'One' }]
		}
	],
	channels: [
		{
			channel: {
				id: 'c2',
				name: 'Two',
				icon_url: null,
				category: null,
				has_catchup: false,
				catchup_days: null
			},
			programs: []
		}
	],
	airings: [
		{
			follow_id: 'f',
			source: 'tuner',
			title: 'News',
			subtitle: null,
			description: null,
			sides: [],
			start_time: at(-0.5),
			end_time: at(0.5),
			live: true,
			image_url: null,
			tint: null,
			channel: { id: 't1', name: 'BBC One', logo_url: null },
			channels: [],
			entry_id: 'g1'
		}
	]
};

const READING = ['read-next', 'next-in-series', 'recent-audiobooks', 'recent-books'];
const LIVE = ['live-tv', 'iptv-follows', 'iptv-channels'];

describe('homePage', () => {
	it.each([
		[
			'the default order',
			menu('movies', 'tv', 'sports', 'livetv', 'iptv', 'audiobooks', 'books'),
			['recent', 'recent-sports', ...LIVE, ...READING]
		],
		[
			'books first',
			menu('books', 'livetv', 'movies', 'sports'),
			[...READING, ...LIVE, 'recent', 'recent-sports']
		]
	])('%s', (_, m, want) => {
		expect(homePage(full, live, m, now).map((r) => r.key)).toEqual(want);
	});

	it('opens a book in the format it is kept in', () => {
		const rows = homePage(full, null, menu('books'), now);
		const first = (key: string) => rows.find((r) => r.key === key)?.tiles[0];
		expect(first('read-next')).toMatchObject({ href: '/audiobooks/r', progress: 40 });
		expect(first('next-in-series')).toMatchObject({ href: '/books/n', meta: 'Saga, book 2' });
		expect(first('recent-audiobooks')?.href).toBe('/audiobooks/a');
	});

	it('plays what is on now', () => {
		const rows = homePage(full, live, menu('livetv'), now);
		const hrefs = LIVE.map((key) => rows.find((r) => r.key === key)?.tiles[0].href);
		expect(hrefs).toEqual([
			'/play/channel/t1',
			'/play/channel/c1?source=iptv',
			'/play/channel/c2?source=iptv'
		]);
	});
});

describe('firstSteps', () => {
	it.each([
		[['movies', 'books', 'livetv'], 'Add a media folder in Settings, or turn on discovery lists'],
		[['books'], 'Add a media folder in Settings, and'],
		[['livetv'], 'Connect a tuner in Settings'],
		[['books', 'livetv', 'iptv'], 'Add a media folder, connect a tuner or add an IPTV source'],
		[[], 'Every section is hidden']
	])('%j', (ids, want) => expect(firstSteps(new Set(ids))).toContain(want));
});

describe('comingUpAfter', () => {
	it.each([
		['Recently added, as in kobapp', ['up-next', 'recent', 'for-you'], 'recent'],
		['Recently added when nothing is up next', ['recent', 'for-you'], 'recent'],
		['Up next when nothing was added', ['up-next', 'for-you'], 'up-next'],
		['the first row of a Home without films and TV', ['sports', 'reading'], 'sports'],
		['nothing on an empty Home', [], undefined]
	])('follows %s', (_, keys, want) => {
		expect(comingUpAfter(keys.map((key) => ({ key })))).toBe(want);
	});
});
