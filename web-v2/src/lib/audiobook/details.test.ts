import { describe, expect, it } from 'vitest';
import type { Book } from '#lib/api/types.js';
import { formFor, patchFrom } from './details.js';

const book = {
	title: 'T',
	authors: [
		{ id: '1', name: 'A' },
		{ id: '2', name: 'B' }
	],
	narrator: null,
	is_abridged: false,
	series_name: 'S',
	series_index: 2,
	publisher: null,
	pubdate: '2020-05-01T00:00:00Z',
	genres: ['x', 'y'],
	description: null
} as unknown as Book;

describe('details form', () => {
	it('fills from the book and round-trips', () => {
		const f = formFor(book);
		expect(f).toMatchObject({
			authors: 'A, B',
			seriesIndex: '2',
			pubdate: '2020-05-01',
			genres: 'x, y',
			narrator: ''
		});
		expect(patchFrom(f)).toEqual({
			title: 'T',
			authors: [{ name: 'A' }, { name: 'B' }],
			narrator: '',
			is_abridged: false,
			series_name: 'S',
			series_index: 2,
			publisher: '',
			pubdate: '2020-05-01',
			genres: ['x', 'y'],
			description: ''
		});
	});

	it.each([
		[{ title: '  ' }, 'A title is needed.'],
		[{ seriesIndex: 'two' }, 'The series number must be a number.']
	])('rejects %j', (change, msg) => {
		expect(patchFrom({ ...formFor(book), ...change })).toBe(msg);
	});

	it('drops the series number with the series', () => {
		const p = patchFrom({ ...formFor(book), series: '' });
		expect(typeof p !== 'string' && [p.series_name, p.series_index]).toEqual([null, null]);
	});
});
