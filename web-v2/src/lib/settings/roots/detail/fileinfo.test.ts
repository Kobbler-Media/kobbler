import { describe, expect, it } from 'vitest';
import type { MediaRootFile } from '#lib/api/types.js';
import { externalIds, fileRows, readNotes, readRows, sidecarRows } from './fileinfo.js';

const base = {
	id: 'f',
	media_root_id: 'r',
	file_path: '/m/a.mkv',
	file_name: 'a.mkv',
	file_size: 2048,
	match_status: 'review',
	entity_type: null,
	entity_id: null,
	interpretation: null,
	match_candidates: null,
	sidecar_metadata: null,
	available: true,
	created_at: ''
} satisfies MediaRootFile;

describe('fileRows', () => {
	it('describes the file', () => {
		expect(fileRows(base).map((r) => r[0])).toEqual(['Location', 'Size', 'Status', 'On disk']);
		expect(
			fileRows({ ...base, entity_type: 'tv_episode', available: false, file_size: null }).slice(1)
		).toEqual([
			['Size', 'Unknown'],
			['Status', 'Ready to add'],
			['On disk', 'No, it was not found at the last scan'],
			['Matched to', 'TV episode']
		]);
	});
});

describe('readRows', () => {
	it.each([
		[null, []],
		[
			{ media_type: 'movie', movie_title: 'Inception', movie_year: 2010 },
			[
				['Title', 'Inception'],
				['Year', '2010']
			]
		],
		[
			{ media_type: 'tv', show_name: 'Lost', season: 1, episodes: [2, 3] },
			[
				['Show', 'Lost'],
				['Season', '1'],
				['Episodes', '2, 3']
			]
		],
		[
			{ media_type: 'book', title: 'Dune', authors: ['A', 'B'], series: 'S', series_name: 'S' },
			[
				['Title', 'Dune'],
				['Authors', 'A, B'],
				['Series', 'S']
			]
		],
		[{ media_type: 'other', title: 'x' }, []]
	])('%o', (interp, want) =>
		expect(readRows({ ...base, interpretation: interp as Record<string, unknown> | null })).toEqual(
			want
		)
	);
});

describe('notes and ids', () => {
	it('explains conflicts and generic names', () => {
		const f = {
			...base,
			interpretation: {
				is_title_conflict: true,
				probe_title: 'A',
				interpret_title: 'B',
				is_generic_filename: true
			}
		};
		expect(readNotes(f)).toEqual([
			'The title inside the file and the file name disagree: the file says "A", its name says "B".',
			'The file name says little, so the title came from the folder name.'
		]);
		expect(readNotes(base)).toEqual([]);
	});
	it('lists external ids and sidecar data', () => {
		const f = {
			...base,
			interpretation: { sidecar_ids: { tmdb_id: '1', imdb_id: '', isbn: 9 } },
			sidecar_metadata: { title: 'T', genres: ['a', 'b'], empty: null }
		};
		expect(externalIds(f)).toEqual([
			['TMDB', '1'],
			['ISBN', '9']
		]);
		expect(sidecarRows(f)).toEqual([
			['Title', 'T'],
			['Genres', 'a, b']
		]);
	});
});
