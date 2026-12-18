import { describe, expect, it } from 'vitest';
import type { MediaRootFileLite, MediaRootStats } from '#lib/api/types.js';
import {
	createDefaults,
	interpretedTitle,
	rowSub,
	needsMatch,
	relativePath,
	rootState,
	rowFromLite,
	rowFromSearch,
	statItems,
	statusLabel,
	suggestedQuery
} from './labels.js';

describe('rootState', () => {
	it.each([
		[{ enabled: false, scan_status: 'idle', scan_error: null }, 'disabled'],
		[{ enabled: true, scan_status: 'error', scan_error: 'Directory not found: /x' }, 'unavailable'],
		[{ enabled: true, scan_status: 'error', scan_error: 'boom' }, 'error'],
		[{ enabled: true, scan_status: 'idle', scan_error: 'boom' }, 'error'],
		[{ enabled: true, scan_status: 'scanning', scan_error: null }, 'scanning'],
		[{ enabled: true, scan_status: 'idle', scan_error: null }, 'idle']
	] as const)('%o -> %s', (r, want) => {
		expect(rootState(r)).toBe(want);
	});
});

describe('statItems', () => {
	it('drops empty statuses and keeps the work-first order', () => {
		const stats: MediaRootStats = {
			total_files: 6,
			added: 3,
			review: 1,
			ambiguous: 0,
			unmatched: 2,
			ignored: 0,
			pending: 0,
			identified: 0
		};
		expect(statItems(stats).map((s) => [s.status, s.count])).toEqual([
			['review', 1],
			['unmatched', 2],
			['added', 3]
		]);
	});
	it('handles a root with no stats', () => expect(statItems(undefined)).toEqual([]));
});

describe('relativePath', () => {
	it.each([
		['/media/tv/Show/a.mkv', '/media/tv', 'Show/a.mkv'],
		['/media/tv/Show/a.mkv', '/media/tv/', 'Show/a.mkv'],
		['/media/tvx/a.mkv', '/media/tv', '/media/tvx/a.mkv'],
		['/elsewhere/a.mkv', '/media', '/elsewhere/a.mkv']
	])('%s under %s', (p, root, want) => expect(relativePath(p, root)).toBe(want));
});

describe('interpretedTitle', () => {
	it.each([
		[null, undefined],
		[{}, undefined],
		[{ show_name: 'Lost', season: 1, episode: 3 }, 'Lost S01E03'],
		[{ show_name: 'Lost', season: 2, episodes: [4, 5] }, 'Lost S02E04'],
		[{ movie_title: 'Inception', movie_year: 2010 }, 'Inception (2010)'],
		[{ title: 'Dune', year: '1965' }, 'Dune (1965)'],
		[{ series_name: 'Stormlight', title: 'Words' }, 'Stormlight']
	])('%o', (interp, want) =>
		expect(interpretedTitle(interp as Record<string, unknown> | null)).toBe(want)
	);
});

describe('suggestedQuery', () => {
	it.each([
		['movie', { movie_title: 'Inception', movie_year: 2010 }, 'Inception 2010'],
		['movie', { movie_year: 2010 }, ''],
		['tv', { show_name: 'Lost', show_year: 2004 }, 'Lost 2004'],
		['sport', { show_name: 'Formula 1' }, 'Formula 1'],
		['book', { title: 'Dune', authors: ['Frank Herbert', 'X'] }, 'Dune Frank Herbert'],
		['audiobook', { authors: ['Andy Weir'] }, 'Andy Weir'],
		['tv', null, '']
	] as const)('%s %o', (t, interp, want) =>
		expect(suggestedQuery(t, interp as Record<string, unknown> | null)).toBe(want)
	);
});

describe('rows', () => {
	it('maps a lite file', () => {
		const f = {
			id: '1',
			media_root_id: 'r',
			file_path: '/m/a.mkv',
			file_name: 'a.mkv',
			file_size: 10,
			match_status: 'review',
			entity_type: null,
			entity_id: null,
			interpretation: { movie_title: 'A' },
			available: false,
			created_at: ''
		} satisfies MediaRootFileLite;
		expect(rowFromLite(f)).toEqual({
			id: '1',
			name: 'a.mkv',
			path: '/m/a.mkv',
			status: 'review',
			title: 'A',
			size: 10,
			available: false
		});
	});
	it.each([
		[{ show_name: 'Lost', movie_title: null, book_title: null, series_name: null }, 'Lost'],
		[
			{ show_name: null, movie_title: null, book_title: 'Words', series_name: 'Stormlight' },
			'Words'
		],
		[
			{ show_name: null, movie_title: null, book_title: 'Stormlight', series_name: 'Stormlight' },
			'Stormlight'
		],
		[{ show_name: null, movie_title: null, book_title: null, series_name: null }, undefined]
	])('maps a search hit %o', (names, want) => {
		const r = rowFromSearch({
			id: '1',
			file_name: 'a',
			file_path: '/a',
			match_status: 'unmatched',
			entity_type: null,
			...names
		});
		expect(r.title).toBe(want);
		expect(r.status).toBe('unmatched');
	});
});

describe('status helpers', () => {
	it.each([
		['review', 'Ready to add', true],
		['added', 'In library', false],
		['ignored', 'Ignored', false],
		['unmatched', 'No match', true],
		['weird', 'weird', false]
	])('%s', (s, label, needs) => {
		expect(statusLabel(s)).toBe(label);
		expect(needsMatch(s)).toBe(needs);
	});
});

describe('createDefaults', () => {
	it.each([
		[
			'movie',
			{ movie_title: 'Inception', movie_year: 2010 },
			{ title: 'Inception', extra: '2010' }
		],
		['tv', { show_name: 'Lost', season: 1, episode: 2 }, { title: 'Lost', extra: '' }],
		['sport', { show_name: 'F1', year: 2024 }, { title: 'F1', extra: '2024' }],
		[
			'book',
			{ title: 'Dune', authors: ['Frank Herbert'] },
			{ title: 'Dune', extra: 'Frank Herbert' }
		],
		['audiobook', null, { title: '', extra: '' }]
	] as const)('%s %o', (t, interp, want) =>
		expect(createDefaults(t, interp as Record<string, unknown> | null)).toEqual(want)
	);
});

describe('rowSub', () => {
	const row = (p: Partial<import('./labels.js').FileRow>) => ({
		id: '1',
		name: 'a.mkv',
		path: '/m/a.mkv',
		status: 'added' as const,
		size: null,
		available: true,
		...p
	});
	it.each([
		[{ title: 'Inception (2010)', path: '/m/Inception (2010)/x.mkv' }, 'Inception (2010)'],
		[{ title: 'misc', path: '/m/misc/x.mkv' }, 'misc'],
		[{ title: 'Lost S01E02', path: '/m/Lost/Season 01/x.mkv' }, 'Lost S01E02 · Lost/Season 01'],
		[{ title: 'Lost S01E02', path: '/m/Lost/x.mkv' }, 'Lost S01E02'],
		[{ path: '/m/a/b.mkv', size: 2048, available: false }, 'a · 2.0 KB · missing on disk'],
		[{}, '']
	])('%o', (p, want) => expect(rowSub(row(p), '/m')).toBe(want));
});
