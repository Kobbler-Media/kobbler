import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));
vi.mock('#lib/settings/places.js', () => ({ settingHref: () => '', settingPlace: () => '' }));

const { beyond, wallOf, withArt, within } = await import('./wall.js');
import type { WallEntry } from '#lib/api/search.js';
import type { ResultItem } from './results.js';

const own = (type: string, id: string, title: string, extra = {}) =>
	({
		from: 'library',
		hit: {
			type,
			id,
			title,
			name: title,
			year: 2021,
			authors: ['Frank Herbert'],
			is_in_library: true,
			...extra
		}
	}) as unknown as WallEntry;
const known = (
	media_type: 'movie' | 'tv' | 'book',
	provider_id: string,
	title: string,
	extra = {}
) =>
	({
		from: 'catalogue',
		item: { provider: 'tmdb', provider_id, media_type, title, year: 2024, ...extra }
	}) as unknown as WallEntry;
const found = (key: string, title: string, by: string, extra = {}): ResultItem => ({
	key,
	kind: '',
	title,
	by,
	href: '/' + key,
	...extra
});
const keys = (items: ResultItem[]) => items.map((i) => i.key);

const wall = wallOf([
	own('movie', 'm1', 'Dune'),
	known('tv', '4', 'Dune: Prophecy', { library_id: 's9', want_status: 'wanted' }),
	known('book', '5', 'Dune', { provider: 'hardcover', authors: ['Frank Herbert'] }),
	own('tv_show', 's1', 'Dune'),
	own('person', 'p1', 'Denis'),
	own('tv_episode', 'e1', '', { show_id: 's1', show_title: 'Dune', episode_title: 'One' }),
	own('tv_episode', 'e2', '', { show_id: 's2', show_title: 'SNL', episode_title: 'Dune' })
]);

describe('wallOf', () => {
	it('keeps the order it was ranked in, with episodes apart', () => {
		expect(keys(wall.titles)).toEqual([
			'movie:m1',
			'find:tv:tmdb:4',
			'find:book:hardcover:5',
			'tv_show:s1',
			'person:p1'
		]);
		expect(keys(wall.parts)).toEqual(['tv_episode:e1', 'tv_episode:e2']);
	});

	it('opens a held title in the library, and offers to add one that is not', () => {
		const [, show, book] = wall.titles;
		expect([show.href, show.status, show.want]).toEqual(['/tv/s9', 'wanted', undefined]);
		expect([book.href, book.detail, book.want?.id]).toEqual([
			'/discover/book/hardcover/5',
			'Frank Herbert',
			'5'
		]);
	});
});

describe('within', () => {
	it.each([
		['movies', ['movie:m1']],
		['tv', ['find:tv:tmdb:4', 'tv_show:s1', 'tv_episode:e1', 'tv_episode:e2']],
		['books', ['find:book:hardcover:5']],
		['people', ['person:p1']]
	] as const)('%s', (scope, want) => {
		const w = within(wall, scope);
		expect(keys([...w.titles, ...w.parts])).toEqual(want);
	});
});

describe('beyond', () => {
	it.each([
		['the same film by name and year', found('find:movie:tmdb:9', 'DUNE', '2021'), false],
		['a film of another year', found('find:movie:tmdb:9', 'Dune', '1984'), true],
		['the same number', found('find:tv:tmdb:4', 'Renamed', '2024'), false],
		['the same page', found('find:movie:tvdb:1', 'Other', '2000', { href: '/movies/m1' }), false],
		['a book like the film', found('find:book:hardcover:8', 'Dune', 'Someone Else'), true],
		['the same book', found('find:book:hardcover:8', 'Dune', 'Frank Herbert'), false]
	])('%s', (_, item, want) => expect(beyond(wall, [item]).length > 0).toBe(want));
});

it('fills in missing art and leaves the rest', () => {
	const got = withArt(
		wallOf([known('movie', '1', 'A'), known('movie', '2', 'B', { poster_url: 'own' })]),
		[
			found('find:movie:tmdb:1', 'A', '', { thumb: 'late' }),
			found('find:movie:tmdb:2', 'B', '', { thumb: 'late' })
		]
	);
	expect(got.titles.map((i) => i.thumb)).toEqual(['late', 'own']);
});
