import { describe, expect, it } from 'vitest';
import {
	rootJobSettled,
	detectHint,
	fileCounts,
	folderName,
	lastScanLabel,
	rootStatus,
	typeLabel
} from './roots.js';

const base = { enabled: true, scan_status: 'idle' as const, scan_error: null, error_count: 0 };

describe('rootStatus', () => {
	it.each([
		[{ ...base, enabled: false, scan_status: 'scanning' as const }, 'Off', 'quiet'],
		[{ ...base, scan_status: 'scanning' as const }, 'Scanning', 'busy'],
		[
			{ ...base, scan_status: 'error' as const, scan_error: 'Directory not found: /x' },
			'Folder not found',
			'bad'
		],
		[
			{ ...base, scan_status: 'error' as const, scan_error: 'boom', error_count: 1 },
			'Scan failed',
			'bad'
		],
		[
			{ ...base, scan_status: 'error' as const, scan_error: 'boom', error_count: 3 },
			'Scan failed 3 times',
			'bad'
		],
		[base, 'Ready', 'ok']
	])('%j', (r, label, tone) => {
		expect(rootStatus(r)).toEqual({ label, tone });
	});
});

describe('lastScanLabel', () => {
	const now = new Date('2026-12-17T12:00:00Z');
	it.each([
		[null, 'Never scanned'],
		['2026-12-17T11:59:30Z', 'Scanned just now'],
		['2026-12-17T11:15:00Z', 'Scanned 45 min ago'],
		['2026-12-17T11:00:00Z', 'Scanned 1 hour ago'],
		['2026-12-17T07:00:00Z', 'Scanned 5 hours ago'],
		['2026-12-16T12:00:00Z', 'Scanned 1 day ago'],
		['2026-12-01T12:00:00Z', 'Scanned 16 days ago'],
		['2026-01-05T12:00:00Z', 'Scanned 5 Jan 2026']
	])('%s', (iso, want) => {
		expect(lastScanLabel(iso, now)).toBe(want);
	});
});

describe('fileCounts', () => {
	const stats = {
		total_files: 1234,
		added: 1200,
		review: 2,
		ambiguous: 1,
		unmatched: 1,
		ignored: 0,
		pending: 0,
		identified: 0
	};
	it.each([
		[{}, ''],
		[{ stats: { ...stats, total_files: 1, review: 0, ambiguous: 0, unmatched: 0 } }, '1 file'],
		[{ stats }, '1,234 files, 4 to review']
	])('%j', (r, want) => {
		expect(fileCounts(r)).toBe(want);
	});
});

describe('detectHint', () => {
	const counts = { book: 0, video: 12, audio: 0, subtitle: 3 };
	it.each([
		[null, ''],
		[
			{ suggested_type: 'movie' as const, confidence: 'high' as const, counts, files_sampled: 15 },
			'Found movies, from 12 media files.'
		],
		[
			{ suggested_type: 'tv' as const, confidence: 'low' as const, counts, files_sampled: 15 },
			'Looks like TV shows, from 12 media files.'
		],
		[
			{ suggested_type: null, confidence: null, counts, files_sampled: 15 },
			'Could not tell what this folder holds. Pick a type.'
		],
		[
			{
				suggested_type: null,
				confidence: null,
				counts: { book: 0, video: 0, audio: 0, subtitle: 0 },
				files_sampled: 0
			},
			'No media files found in this folder yet. Pick a type.'
		]
	])('%j', (d, want) => {
		expect(detectHint(d)).toBe(want);
	});
});

describe('small helpers', () => {
	it.each([
		['/media/movies', 'movies'],
		['/media/tv/', 'tv'],
		['/', '']
	])('folderName %s', (p, want) => expect(folderName(p)).toBe(want));
	it.each([
		['tv', 'TV shows'],
		['audiobook', 'Audiobooks'],
		['weird', 'weird']
	])('typeLabel %s', (t, want) => expect(typeLabel(t)).toBe(want));
});

describe('rootJobSettled', () => {
	it.each([
		[{ entity_type: 'media_root', status: 'completed' }, true],
		[{ entity_type: 'media_root', status: 'failed' }, true],
		[{ entity_type: 'media_root', status: 'running' }, false],
		[{ entity_type: 'book', status: 'completed' }, false],
		[null, false]
	])('%j', (ev, want) => expect(rootJobSettled(ev)).toBe(want));
});
