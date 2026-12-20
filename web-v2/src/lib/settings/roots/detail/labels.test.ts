import { describe, expect, it } from 'vitest';
import type { MediaRootStats } from '#lib/api/types.js';
import { needsMatch, relativePath, rootState, statItems, statusLabel } from './labels.js';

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
