import { describe, expect, it } from 'vitest';
import type { Book } from '#lib/api/types.js';
import { chasing, missing, seriesOf } from './want.js';

const b = (id: string, over: Partial<Book> = {}) =>
	({
		id,
		title: id,
		is_in_library: false,
		want_status: 'none',
		series_id: null,
		series_name: null,
		...over
	}) as Book;

describe('missing and chasing', () => {
	const books = [
		b('own', { is_in_library: true }),
		b('none'),
		b('wanted', { want_status: 'wanted' }),
		b('dl', { want_status: 'downloading' }),
		b('skip', { want_status: 'skipped' }),
		b('failed', { want_status: 'failed' })
	];
	it('missing is unowned, not wanted, not skipped', () =>
		expect(missing(books).map((x) => x.id)).toEqual(['none', 'failed']));
	it('chasing is unowned and actively wanted', () =>
		expect(chasing(books).map((x) => x.id)).toEqual(['wanted', 'dl']));
});

describe('seriesOf', () => {
	it('counts memberships, most first, then by name', () => {
		const books = [
			b('1', { series_id: 's1', series_name: 'Beta' }),
			b('2', { series_id: 's2', series_name: 'Alpha' }),
			b('3', {
				series_memberships: [
					{ series_id: 's1', series_name: 'Beta', series_index: 2, is_primary: true },
					{ series_id: 's3', series_name: 'Omni', series_index: null, is_primary: false }
				]
			}),
			b('4')
		];
		expect(seriesOf(books)).toEqual([
			{ id: 's1', name: 'Beta', count: 2 },
			{ id: 's2', name: 'Alpha', count: 1 },
			{ id: 's3', name: 'Omni', count: 1 }
		]);
	});
});
