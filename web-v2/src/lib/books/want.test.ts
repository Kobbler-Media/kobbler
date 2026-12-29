import { describe, expect, it } from 'vitest';
import type { Book } from '#lib/api/types.js';
import { chasing, missing } from './want.js';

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
