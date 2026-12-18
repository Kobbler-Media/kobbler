import type { LibraryStats, MediaRoot } from '#lib/api/types.js';

const WAITING = ['pending', 'identified', 'unmatched', 'ambiguous', 'review'] as const;

export function filesWaiting(root: Pick<MediaRoot, 'stats'>): number {
	const s = root.stats;
	return s ? WAITING.reduce((n, k) => n + s[k], 0) : 0;
}

export interface SortFolder {
	root: MediaRoot;
	count: number;
}

export function sortFolders(roots: MediaRoot[]): SortFolder[] {
	return roots.map((root) => ({ root, count: filesWaiting(root) }));
}

/** The menu badge: files the scans could not place plus rows in Sent in, the same two counts /manage/sort adds up. */
export function toSortTotal(
	stats: Pick<LibraryStats, 'files_to_sort' | 'ingest_pending'> | null
): number {
	return (stats?.files_to_sort ?? 0) + (stats?.ingest_pending ?? 0);
}
