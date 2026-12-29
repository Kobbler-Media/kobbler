import { describe, expect, it } from 'vitest';
import type { Book } from '#lib/api/types.js';
import { editPayload, type EditForm } from './edit.js';

const book = {
	title: 'Dune',
	authors: [{ id: 'a', name: 'Frank Herbert' }],
	series_name: 'Dune',
	series_index: 1,
	publisher: null,
	pubdate: '1965-08-01T00:00:00Z',
	language: 'en',
	genres: ['SF'],
	description: 'Spice.'
} as unknown as Book;

const form = (over: Partial<EditForm> = {}): EditForm => ({
	title: 'Dune',
	authors: 'Frank Herbert',
	series: 'Dune',
	seriesIndex: '1',
	publisher: '',
	pubdate: '1965-08-01',
	language: 'en',
	genres: 'SF',
	description: 'Spice.',
	...over
});

describe('editPayload', () => {
	it('is null when nothing changed', () => expect(editPayload(form(), book)).toBeNull());
	it('is null without a title or with a bad series number', () => {
		expect(editPayload(form({ title: '  ' }), book)).toBeNull();
		expect(editPayload(form({ seriesIndex: 'two' }), book)).toBeNull();
	});
	it.each<[Partial<EditForm>, Record<string, unknown>]>([
		[{ title: ' Dune Messiah ' }, { title: 'Dune Messiah' }],
		[
			{ authors: 'Frank Herbert, Brian Herbert' },
			{ authors: [{ name: 'Frank Herbert' }, { name: 'Brian Herbert' }] }
		],
		[{ seriesIndex: '2.5' }, { series_name: 'Dune', series_index: 2.5 }],
		[{ publisher: 'Chilton' }, { publisher: 'Chilton' }],
		[{ pubdate: '1966-01-02' }, { pubdate: '1966-01-02' }],
		[{ genres: 'SF, Classic' }, { genres: ['SF', 'Classic'] }],
		[{ genres: '' }, { genres: [] }]
	])('%j', (over, out) => expect(editPayload(form(over), book)).toEqual(out));

	it('does not send emptied text fields, which the API would ignore', () => {
		expect(
			editPayload(
				form({ description: '', series: '', pubdate: '', language: ' ', authors: '' }),
				book
			)
		).toBeNull();
	});
});
