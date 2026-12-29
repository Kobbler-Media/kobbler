import { describe, expect, it } from 'vitest';
import {
	COMBINE,
	CURRENT,
	EDITED,
	changedKeys,
	combined,
	compareRows,
	formValue,
	optionsFor,
	pickedOption,
	same,
	useAll,
	type FieldSpec,
	type Source
} from './sources.js';

const title: FieldSpec = { key: 'title', label: 'Title', kind: 'text' };
const year: FieldSpec = { key: 'year', label: 'Year', kind: 'text' };
const overview: FieldSpec = { key: 'description', label: 'Description', kind: 'long' };
const genres: FieldSpec = { key: 'genres', label: 'Genres', kind: 'list', combine: true };
const poster: FieldSpec = { key: 'poster', label: 'Poster', kind: 'art' };

const current = {
	title: 'The Bear',
	year: '2022',
	description: 'A chef comes home.',
	genres: 'Drama',
	poster: '/api/v1/admin/tv/shows/1/poster'
};
const tmdb: Source = {
	id: 'tmdb',
	label: 'TMDB',
	values: {
		title: 'The Bear',
		year: '2022',
		description: 'Carmy comes home to Chicago.',
		genres: ['Comedy', 'Drama'],
		poster: 'https://img/tmdb.jpg'
	}
};
const tvdb: Source = {
	id: 'tvdb',
	label: 'TVDB',
	values: {
		title: 'The Bear',
		year: '',
		description: 'A young chef returns.',
		genres: ['drama', 'Food'],
		poster: null
	}
};

describe('same', () => {
	it.each([
		['text', ' The Bear ', 'The Bear', true],
		['text', '2022', 2022, true],
		['text', '', null, true],
		['list', 'Drama, Comedy', ['comedy', 'drama'], true],
		['list', ['Drama'], ['Drama', 'Food'], false],
		['art', 'a', 'a', true]
	] as const)('%s %o vs %o', (kind, a, b, want) => {
		expect(same(kind, a, b)).toBe(want);
	});
});

describe('combined', () => {
	it('keeps the first spelling and the order things were met', () => {
		expect(combined(['Drama', ['Comedy', 'Drama'], 'drama, Food'])).toEqual([
			'Drama',
			'Comedy',
			'Food'
		]);
	});
});

describe('optionsFor', () => {
	it('offers yours, each source with a value, and for lists all of them combined', () => {
		expect(optionsFor(genres, current, [tmdb, tvdb]).map((o) => [o.id, o.label, o.value])).toEqual([
			[CURRENT, 'Yours', 'Drama'],
			['tmdb', 'TMDB', ['Comedy', 'Drama']],
			['tvdb', 'TVDB', ['drama', 'Food']],
			[COMBINE, 'All of them combined', ['Drama', 'Comedy', 'Food']]
		]);
	});
	it('leaves out a source with nothing for the field', () => {
		expect(optionsFor(year, current, [tmdb, tvdb]).map((o) => o.id)).toEqual([CURRENT, 'tmdb']);
	});
	it('offers no combination when only one list has anything', () => {
		expect(optionsFor(genres, { ...current, genres: '' }, [tmdb]).map((o) => o.id)).toEqual([
			CURRENT,
			'tmdb'
		]);
	});
});

describe('pickedOption', () => {
	const opts = optionsFor(genres, current, [tmdb, tvdb]);
	it.each([
		['Drama', CURRENT],
		['Comedy, Drama', 'tmdb'],
		['Drama, Comedy, Food', COMBINE],
		['Western', EDITED]
	])('%s is %s', (v, id) => {
		expect(pickedOption(genres, v, opts)).toBe(id);
	});
});

describe('compareRows', () => {
	it('shows a row for each field a source disagrees on and names the rest', () => {
		const r = compareRows([title, year, overview, genres, poster], current, [tmdb, tvdb]);
		expect(r.rows.map((f) => f.key)).toEqual(['description', 'genres', 'poster']);
		expect(r.same.map((f) => f.label)).toEqual(['Title', 'Year']);
	});
	it('has nothing to compare without sources', () => {
		expect(compareRows([title, genres], current, [])).toEqual({ rows: [], same: [] });
	});
});

describe('useAll', () => {
	it('takes every value the source has, in the form shape', () => {
		const d = useAll([title, year, overview, genres, poster], { ...current }, tvdb);
		expect(d).toEqual({ ...current, description: 'A young chef returns.', genres: 'drama, Food' });
	});
});

describe('formValue', () => {
	it('keeps titles with commas whole', () => {
		const titles: FieldSpec = {
			key: 'alternate_titles',
			label: 'Other titles',
			kind: 'list',
			combine: true,
			array: true
		};
		expect(formValue(titles, ['Crouching Tiger, Hidden Dragon'])).toEqual([
			'Crouching Tiger, Hidden Dragon'
		]);
		expect(formValue(genres, ['Comedy', 'Drama'])).toBe('Comedy, Drama');
	});
});

describe('changedKeys', () => {
	it('ignores whitespace and list order', () => {
		const specs = [title, year, overview, genres];
		expect(
			changedKeys(specs, { ...current, title: 'The Bear ', genres: 'Drama' }, current)
		).toEqual([]);
		expect(
			changedKeys(specs, { ...current, description: 'New', genres: 'Drama, Food' }, current)
		).toEqual(['description', 'genres']);
	});
});
