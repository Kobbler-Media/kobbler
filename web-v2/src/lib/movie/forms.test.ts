import { describe, expect, it } from 'vitest';
import type { Movie } from '#lib/api/types.js';
import { movieForm, moviePatch } from './forms.js';

const movie = {
	title: 'Heat',
	sort_title: null,
	original_title: null,
	year: 1995,
	release_date: '1995-12-15',
	content_rating: 'R',
	runtime: 170,
	genres: ['Crime', 'Drama'],
	description: null,
	alternate_titles: ['Heat (1995)']
} as unknown as Movie;

describe('movie edit', () => {
	it('round-trips and leaves blanks out', () => {
		expect(moviePatch(movieForm(movie))).toEqual({
			title: 'Heat',
			year: 1995,
			release_date: '1995-12-15',
			content_rating: 'R',
			runtime: 170,
			genres: ['Crime', 'Drama'],
			alternate_titles: ['Heat (1995)']
		});
	});
	it('opens a movie with no genres on file', () => {
		expect(movieForm({ ...movie, genres: null })).toMatchObject({ genres: '' });
	});
	it.each([
		[{ title: ' Heat (1995) ' }, { title: 'Heat (1995)' }],
		[
			{ year: '1996', runtime: '171' },
			{ year: 1996, runtime: 171 }
		],
		[{ genres: 'Crime, Thriller' }, { genres: ['Crime', 'Thriller'] }],
		[{ description: '  A heist.  ' }, { description: 'A heist.' }],
		[{ alternate_titles: [' Heat, the Movie ', ''] }, { alternate_titles: ['Heat, the Movie'] }],
		[{ alternate_titles: [] }, { alternate_titles: [] }]
	])('sends %o', (change, want) => {
		expect(moviePatch({ ...movieForm(movie), ...change })).toMatchObject(want);
	});
	it.each([
		['year', '19x5'],
		['release_date', 'soon']
	])('drops a %s it cannot read', (k, v) => {
		expect(moviePatch({ ...movieForm(movie), [k]: v })).not.toHaveProperty(k);
	});
});
