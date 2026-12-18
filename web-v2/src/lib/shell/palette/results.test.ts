import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({
	resolve: (id: string, params: Record<string, string> = {}) =>
		id.replace(/\[(\w+)\]/g, (_, k) => params[k])
}));

const { askFrom, parseQuery, shape } = await import('./results.js');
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
const book = (id: string, title: string): SearchHit => ({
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
	has_audiobook: false,
	has_ebook: true,
	narrator: null
});
const person = (id: string): SearchHit => ({
	type: 'person',
	id,
	name: 'Denis Villeneuve',
	sort_name: null,
	image_url: null,
	bio: null,
	movie_count: 2,
	tv_show_count: 0
});
const admin = { canManage: true, isAdmin: true };
const setting = (): SettingHit => ({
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
});

describe('parseQuery', () => {
	it.each([
		['dune', 'all', 'dune'],
		['> restart', 'actions', 'restart'],
		['#tmdb', 'settings', 'tmdb'],
		['@ denis', 'people', 'denis'],
		['? what next', 'ask', 'what next']
	])('%s', (raw, scope, q) => expect(parseQuery(raw)).toEqual({ scope, q }));
});

describe('shape', () => {
	const res = {
		top_hits: [
			movie('m1', 'Dune'),
			movie('m2', 'Dune: Part Two'),
			book('b1', 'Dune'),
			person('p1')
		],
		remaining: [movie('m3', 'Dune: Part Three'), book('b2', 'Dune Messiah')]
	};
	const settings = [setting()];

	it('takes one top tile per family, in order', () => {
		const { top } = shape(res, 'all');
		expect(top.map((t) => t.key)).toEqual(['movie:m1', 'book:b1', 'person:p1']);
	});

	it('lists the rest by section without repeating top tiles', () => {
		const { sections } = shape(res, 'all', admin, 3, settings);
		expect(sections.map((s) => [s.key, s.items.map((i) => i.key)])).toEqual([
			['video', ['movie:m2', 'movie:m3']],
			['books', ['book:b2']],
			['settings', ['setting:s1']]
		]);
	});

	it('caps sections and counts the overflow', () => {
		const many = {
			top_hits: [],
			remaining: Array.from({ length: 5 }, (_, i) => movie('x' + i, 'X'))
		};
		const { sections } = shape(many, 'all');
		expect(sections[0].items).toHaveLength(3);
		expect(sections[0].more).toBe(2);
	});

	it('scopes # to settings with no top tiles', () => {
		const { top, sections } = shape(res, 'settings', admin, 3, settings);
		expect(top).toEqual([]);
		expect(sections.map((s) => s.key)).toEqual(['settings']);
		expect(sections[0].items[0]).toMatchObject({
			title: 'Hardware encoder',
			detail: 'Playback · Converting video',
			href: '/settings/playback?find=hw_encoder'
		});
	});

	it('sends a page hit to its own route, not to settings', () => {
		const page: SearchHit = {
			type: 'page',
			id: 'calendar',
			label: 'Calendar',
			path: '/calendar',
			aliases: [],
			icon: 'calendar'
		};
		const { sections } = shape({ top_hits: [], remaining: [page] }, 'all', {
			canManage: false,
			isAdmin: false
		});
		expect(sections[0].items[0].href).toBe('/calendar');
	});

	it('leaves settings out of the actions scope', () => {
		const { sections } = shape(res, 'actions', admin, 3, settings);
		expect(sections.map((s) => s.key)).not.toContain('settings');
	});

	it('marks wanted and library status', () => {
		const { top } = shape(res, 'all');
		expect(top[0].status).toBe('library');
		expect(top[1].status).toBe('wanted');
	});
});

describe('askFrom', () => {
	it.each([
		['?which dune books', 'which dune books'],
		['which dune books', 'which dune books'],
		['  ?  ', '']
	])('%j sends %j and stays in Ask with a cleared box', (raw, q) => {
		expect(askFrom(raw)).toEqual({ q, mode: 'ask', query: '' });
	});
});
