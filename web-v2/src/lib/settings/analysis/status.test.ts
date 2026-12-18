import { describe, expect, it } from 'vitest';
import type { SearchBackendStatus } from '#lib/api/ops.js';
import type { VisionHealthSnapshot } from '#lib/api/types.js';
import {
	backfillResult,
	scopeParam,
	scopeTarget,
	searchLine,
	skipDetectResult,
	testResult,
	visionLine
} from './status.js';

const vh = (p: Partial<VisionHealthSnapshot>): VisionHealthSnapshot => ({
	status: 'healthy',
	attempted: 20,
	ok: 20,
	failed: 0,
	last_error: null,
	note: null,
	...p
});

describe('visionLine', () => {
	it.each([
		[vh({}), { badge: 'Working', tone: 'ok', text: '20 of the last 20 images were analysed.' }],
		[
			vh({ status: 'degraded', ok: 15, failed: 5, last_error: 'timeout' }),
			{
				badge: 'Unreliable',
				tone: 'warn',
				text: '5 of the last 20 images could not be analysed.',
				detail: 'timeout'
			}
		],
		[
			vh({ status: 'failing', ok: 0, failed: 20, note: 'x' }),
			{
				badge: 'Failing',
				tone: 'err',
				text: 'No recent image analysed. Detection is running on audio only.'
			}
		],
		[
			vh({ status: 'idle', attempted: 0 }),
			{ badge: 'Idle', tone: 'muted', text: 'Set up, but nothing has been analysed recently.' }
		],
		[
			vh({ status: 'disabled' }),
			{
				badge: 'Off',
				tone: 'muted',
				text: 'Detection uses audio only. Full detection and an embedding service turn this on.'
			}
		]
	])('%o', (v, want) => expect(visionLine(v)).toEqual(want));
});

const st = (p: Partial<SearchBackendStatus>): SearchBackendStatus => ({
	backend_type: 'meilisearch',
	connected: true,
	url: 'http://meili:7700',
	book_count: 1200,
	author_count: 300,
	series_count: 40,
	genre_count: 12,
	embedded_document_count: 900,
	error: null,
	...p
});

describe('searchLine', () => {
	it.each([
		[st({}), false, 'ok', 'Indexed 1,200 books, 300 authors, 40 series, 12 genres.'],
		[
			st({}),
			true,
			'ok',
			'Indexed 1,200 books, 300 authors, 40 series, 12 genres, 900 titles with meaning vectors.'
		],
		[
			st({ book_count: null, embedded_document_count: null }),
			true,
			'ok',
			'Indexed 0 books, 300 authors, 40 series, 12 genres, 0 titles with meaning vectors.'
		],
		[
			st({ connected: false, error: 'refused' }),
			false,
			'err',
			'Library search is not available until it reconnects.'
		]
	])('%o semantic=%s', (s, sem, tone, text) => {
		const l = searchLine(s, sem);
		expect(l.tone).toBe(tone);
		expect(l.text).toBe(text);
	});
	it('carries the error when disconnected', () =>
		expect(searchLine(st({ connected: false, error: 'refused' }), false).detail).toBe('refused'));
});

describe('scopes', () => {
	it.each([
		['all', undefined, 'the whole library'],
		['movie', 'movie', 'all movies'],
		['episode', 'episode', 'all TV episodes']
	] as const)('%s', (s, param, target) => {
		expect(scopeParam(s)).toBe(param);
		expect(scopeTarget(s)).toBe(target);
	});
	it.each([
		['all', 'Analysis queued for every file that is out of date.'],
		['audiobook', 'Analysis queued for audiobooks that are out of date.']
	] as const)('backfill %s', (s, want) => expect(backfillResult(s)).toBe(want));
});

describe('skipDetectResult', () => {
	const r = (p: Partial<Parameters<typeof skipDetectResult>[0]>) => ({
		queued: 0,
		failed: 0,
		seasons: 0,
		movies: 0,
		forced: false,
		...p
	});
	it.each([
		[r({}), 'Everything is up to date. Nothing was queued.'],
		[r({ queued: 3, seasons: 2, movies: 1 }), 'Queued 3 jobs (2 seasons, 1 movie).'],
		[r({ queued: 1, movies: 1 }), 'Queued 1 job (1 movie).'],
		[
			r({ queued: 5, seasons: 5, forced: true }),
			'Queued 5 jobs (5 seasons), including up-to-date items.'
		],
		[
			r({ queued: 2, failed: 1, seasons: 3 }),
			'Queued 2 jobs (3 seasons). 1 job could not be queued.'
		],
		[
			r({ queued: 0, failed: 2, movies: 2 }),
			'Queued 0 jobs (2 movies). 2 jobs could not be queued.'
		]
	])('%o', (x, want) => expect(skipDetectResult(x)).toBe(want));
});

describe('testResult', () => {
	it('names the version', () =>
		expect(testResult({ success: true, message: 'Connection successful', version: '1.12.0' })).toBe(
			'Connected to Meilisearch 1.12.0.'
		));
	it('falls back to the message', () =>
		expect(testResult({ success: true, message: 'Connection successful', version: null })).toBe(
			'Connection successful'
		));
	it('throws the failure', () =>
		expect(() =>
			testResult({ success: false, message: 'Connection failed: refused', version: null })
		).toThrow('Connection failed: refused'));
});
