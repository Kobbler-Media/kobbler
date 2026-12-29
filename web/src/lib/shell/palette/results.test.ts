import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));

vi.mock('#lib/settings/places.js', () => ({
	settingHref: (h: { path: string }) => h.path,
	settingPlace: () => 'Playback · Converting video'
}));

const { appendPage, hasMore, ownStatus, scoped, sections, titleMatches, topOfEach, totalIn } =
	await import('./results.js');
import type { SearchHit, SettingHit } from '#lib/api/search.js';

const movie = (id: string, title: string): SearchHit => ({
	type: 'movie',
	id,
	title,
	year: 2021,
	directors: [],
	genres: [],
	poster_url: null,
	is_in_library: true,
	want_status: 'none',
	first_letter: 'D'
});
const show = (id: string, title: string): SearchHit => ({
	type: 'tv_show',
	id,
	title,
	year: 2024,
	genres: [],
	poster_url: null,
	status: null,
	network: 'HBO',
	first_letter: 'D'
});
const book = (
	id: string,
	title: string,
	formats: 'ebook' | 'audio' | 'both' = 'ebook'
): SearchHit => ({
	type: 'book',
	id,
	title,
	authors: ['Frank Herbert'],
	series_name: null,
	series_index: null,
	cover_url: null,
	is_in_library: false,
	want_status: 'wanted',
	ingest_status: null,
	has_audiobook: formats !== 'ebook',
	has_ebook: formats !== 'audio',
	narrator: null
});
const person = (id: string, name = 'Denis Villeneuve'): SearchHit => ({
	type: 'person',
	id,
	name,
	sort_name: null,
	image_url: null,
	bio: null,
	movie_count: 2,
	tv_show_count: 0
});
const page = (id: string, label: string, path: string): SearchHit => ({
	type: 'page',
	id,
	label,
	path,
	aliases: [],
	icon: ''
});
const setting: SettingHit = {
	id: 's1',
	kind: 'field',
	key: 'hw_encoder',
	label: 'Hardware encoder',
	help: '',
	group_label: 'Playback',
	section_title: 'Converting video',
	path: '/settings/playback?find=hw_encoder',
	admin_only: true,
	advanced: false,
	aliases: []
};
const found = (...hits: SearchHit[]) => ({ top_hits: [], remaining: hits });

describe('sections', () => {
	it.each<[string, string, SearchHit[], string[]]>([
		[
			'movies and shows come before books, however many books rank above them',
			'dune',
			[
				book('b1', 'Dune'),
				book('b2', 'Dune Messiah'),
				movie('m1', 'Dune: Part Two'),
				show('s1', 'Dune: Prophecy')
			],
			['movies', 'tv', 'books']
		],
		[
			'a loose movie match does not push down the books that were meant',
			'mistborn',
			[movie('m1', 'Misbehaviour'), book('b1', 'Mistborn')],
			['books', 'movies']
		],
		[
			'a name puts the person first',
			'denis villeneuve',
			[movie('m1', 'Dune'), person('p1')],
			['people', 'movies']
		],
		[
			'audio-only books get their own section',
			'dune',
			[book('b1', 'Dune', 'both'), book('b2', 'Dune', 'audio')],
			['books', 'audiobooks']
		]
	])('%s', (_, q, hits, want) => {
		expect(sections(found(...hits), { q }).map((s) => s.scope)).toEqual(want);
	});

	it('cuts a section short and says there is more', () => {
		const hits = Array.from({ length: 6 }, (_, i) => movie('x' + i, 'Dune ' + i));
		const [s] = sections(found(...hits), { q: 'dune', perSection: 3 });
		expect([s.items.length, s.more]).toEqual([3, true]);
	});

	it('keeps the best hit first and lists nothing twice', () => {
		const res = {
			top_hits: [movie('m1', 'Dune')],
			remaining: [movie('m1', 'Dune'), movie('m2', 'Dune 2')]
		};
		expect(sections(res, { q: 'dune' })[0].items.map((i) => i.key)).toEqual([
			'movie:m1',
			'movie:m2'
		]);
	});

	it('lets a listed show stand for its seasons and episodes', () => {
		const season = (id: string, show_id: string): SearchHit => ({
			type: 'tv_season',
			id,
			show_id,
			show_title: 'Dune',
			display_title: 'Dune Season 1',
			season_title: null,
			season_identifier: '1',
			season_code: 'S01',
			poster_url: null,
			episode_count: 6,
			is_special: false
		});
		const res = found(season('x1', 's1'), show('s1', 'Dune'), season('x2', 's2'));
		expect(sections(res, { q: 'dune' })[0].items.map((i) => i.key)).toEqual([
			'tv_show:s1',
			'tv_season:x2'
		]);
	});

	it('sends a page to its own route, once', () => {
		const res = found(page('a', 'Live TV', '/livetv'), page('b', 'TV Guide', '/livetv/guide'));
		expect(sections(res, { q: 'live' })[0].items.map((i) => i.href)).toEqual(['/livetv']);
	});
});

describe('topOfEach', () => {
	const keys = (items: { key: string }[]) => items.map((i) => i.key);
	it.each<[string, string, SearchHit[], string[], string[]]>([
		[
			'one of each kind, an exact title before a longer one',
			'dune',
			[
				movie('m1', 'Dune: Part Two'),
				movie('m2', 'Dune'),
				show('s1', 'Dune: Prophecy'),
				book('b1', 'Dune'),
				book('b2', 'Dune Messiah')
			],
			['movie:m2', 'tv_show:s1', 'book:b1'],
			['movie:m1', 'book:b2']
		],
		[
			'a loose match is no top result',
			'dune',
			[movie('m1', 'Dune'), book('b1', 'Dune'), person('p1')],
			['movie:m1', 'book:b1'],
			['person:p1']
		],
		[
			'one kind alone stays in its own section',
			'mistborn',
			[movie('m1', 'Misbehaviour'), book('b1', 'Mistborn')],
			[],
			['book:b1', 'movie:m1']
		]
	])('%s', (_, q, hits, top, rest) => {
		const got = topOfEach(sections(found(...hits), { q }), q);
		expect(keys(got.top)).toEqual(top);
		expect(keys(got.rest.flatMap((s) => s.items))).toEqual(rest);
	});
});

describe('scoped', () => {
	const res = found(
		movie('m1', 'Dune'),
		book('b1', 'Dune'),
		book('b2', 'Dune', 'both'),
		book('b3', 'Dune', 'audio'),
		person('p1'),
		page('c', 'Calendar', '/calendar')
	);
	it.each([
		['movies', ['/movies/m1']],
		['books', ['/books/b1', '/books/b2']],
		['audiobooks', ['/audiobooks/b2', '/audiobooks/b3']],
		['people', ['/people/p1']],
		['settings', ['/settings/playback?find=hw_encoder', '/calendar']]
	] as const)('%s', (scope, want) => {
		expect(scoped(res, scope, { settings: [setting] }).map((i) => i.href)).toEqual(want);
	});

	it('says where a setting lives', () => {
		expect(scoped(null, 'settings', { settings: [setting] })[0]).toMatchObject({
			title: 'Hardware encoder',
			detail: 'Playback · Converting video'
		});
	});
});

describe('titleMatches', () => {
	it.each([
		['Dune: Part Two', 'dune', true],
		['The Dune Encyclopedia', 'dune', true],
		['Amélie', 'amelie', true],
		['Spider-Man', 'spider man', true],
		['Dunkirk', 'dun', true],
		['Undune', 'dune', false],
		['Dunkirk', 'dune', false],
		['Dune', '', false]
	])('%s / %s', (title, q, want) => expect(titleMatches(title, q)).toBe(want));
});

describe('ownStatus', () => {
	it.each([
		[true, 'wanted', 'library'],
		[false, 'wanted', 'wanted'],
		[false, 'downloading', 'wanted'],
		[false, 'pending', undefined],
		[null, null, undefined]
	])('%s %s', (inLib, want, out) => expect(ownStatus(inLib, want)).toBe(out));
});

describe('paging', () => {
	const res = {
		...found(movie('m1', 'Dune'), show('s1', 'Dune'), book('b1', 'Dune')),
		has_more: ['book' as const],
		totals: {
			movie: 4,
			tv_show: 1,
			tv_episode: 12,
			book: 300,
			audiobook: 40,
			audiobook_only: 30,
			series: 2
		}
	};
	it.each([
		['movies', false, 4],
		['tv', false, 13],
		['books', true, 272],
		['audiobooks', true, 40],
		['people', false, null],
		['settings', false, null]
	] as const)('%s: more %s, total %s', (scope, more, total) => {
		expect(hasMore(res, scope)).toBe(more);
		expect(totalIn(res, scope)).toBe(total);
	});

	it('adds a page after what is loaded and takes its word on what is left', () => {
		const next = {
			top_hits: [book('b2', 'Dune 2')],
			remaining: [book('b3', 'Dune 3')],
			has_more: []
		};
		const both = appendPage(res, next);
		expect(scoped(both, 'books').map((i) => i.key)).toEqual(['book:b1', 'book:b2', 'book:b3']);
		expect(hasMore(both, 'books')).toBe(false);
	});
});
