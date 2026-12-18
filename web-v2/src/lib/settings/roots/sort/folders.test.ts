import { describe, expect, it } from 'vitest';
import type { LibraryStats, MediaRoot, MediaRootStats } from '#lib/api/types.js';
import { filesWaiting, sortFolders, toSortTotal } from './folders.js';

const stats = (s: Partial<MediaRootStats>): MediaRootStats => ({
	total_files: 0,
	added: 0,
	review: 0,
	ambiguous: 0,
	unmatched: 0,
	ignored: 0,
	pending: 0,
	identified: 0,
	...s
});
const root = (id: string, media_type: MediaRoot['media_type'], s?: Partial<MediaRootStats>) =>
	({ id, name: id, media_type, is_default: true, stats: s && stats(s) }) as MediaRoot;

describe('To sort folders', () => {
	it('counts every file still waiting for a decision, not the sorted or skipped ones', () => {
		expect(
			filesWaiting(
				root('tv', 'tv', {
					pending: 1,
					identified: 2,
					unmatched: 3,
					ambiguous: 4,
					review: 5,
					added: 50,
					ignored: 9
				})
			)
		).toBe(15);
		expect(filesWaiting(root('new', 'movie'))).toBe(0);
	});

	it('counts only the files on disk per folder; books sent in have their own entry', () => {
		const got = sortFolders([
			root('books', 'book', { unmatched: 1 }),
			root('films', 'movie', { review: 3 })
		]);
		expect(got.map((f) => [f.root.id, f.count])).toEqual([
			['books', 1],
			['films', 3]
		]);
	});

	it('totals files and books sent in for the menu badge', () => {
		expect(toSortTotal({ files_to_sort: 4, ingest_pending: 2 } as LibraryStats)).toBe(6);
		expect(toSortTotal(null)).toBe(0);
	});
});
