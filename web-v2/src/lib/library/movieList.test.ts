import { describe, expect, it } from 'vitest';
import type { Movie } from '#lib/api/types.js';
import { readState } from './list/query.js';
import { movieParams, movies, movieStatus, movieTile } from './movieList.js';

const set = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const read = (qs: string) => readState(new URLSearchParams(qs), movies.spec);

describe('movieParams', () => {
	it.each([
		['', {}],
		['filter=library', { is_in_library: true }],
		['filter=wanted&genre=Drama', { wanted: true, genre: 'Drama' }],
		['q=dune&sort=watched_asc,size_desc', { search: 'dune', sort: 'watched_asc,size_desc' }]
	])('%s', (qs, want) =>
		expect(set(movieParams(read(qs), { limit: 100, offset: 0 }))).toEqual({ limit: 100, ...want })
	);
	it('keeps the filters on a page around a title', () =>
		expect(
			set(movieParams(read('genre=Drama'), { limit: 100, around: 'm1', around_before: 30 }))
		).toEqual({ genre: 'Drama', limit: 100, around: 'm1', around_before: 30 }));
});

describe('movieStatus', () => {
	it.each([
		['on disk', { is_in_library: true, want_status: 'none', streamed_at: null }, 'library'],
		['wanted', { is_in_library: false, want_status: 'wanted', streamed_at: null }, 'wanted'],
		[
			'downloading',
			{ is_in_library: false, want_status: 'downloading', streamed_at: null },
			'wanted'
		],
		[
			'streamed',
			{ is_in_library: false, want_status: 'none', streamed_at: '2026-01-01' },
			undefined
		],
		[
			'streamed and wanted',
			{ is_in_library: false, want_status: 'wanted', streamed_at: '2026-01-01' },
			undefined
		],
		['skipped', { is_in_library: false, want_status: 'skipped', streamed_at: null }, undefined]
	] as const)('%s', (_, m, want) => expect(movieStatus(m)).toBe(want));
});

describe('movieTile', () => {
	const movie = (o: Partial<Movie>) =>
		({ id: 'm1', title: 'M', year: 1999, runtime: 90, created_at: '2026-01-01', ...o }) as Movie;
	it('shows the year, or what the list is ordered by', () => {
		expect(movieTile(movie({}), 'title').meta).toBe('1999');
		expect(movieTile(movie({ size_bytes: 1024 ** 3 }), 'size_desc').meta).toBe('1.0 GB');
	});
	it('shows progress until it is watched', () => {
		expect(movieTile(movie({ watch_position_seconds: 2700 }), 'title').progress).toBe(50);
		expect(
			movieTile(movie({ watch_position_seconds: 2700, watched: true }), 'title').progress
		).toBeNull();
	});
});
