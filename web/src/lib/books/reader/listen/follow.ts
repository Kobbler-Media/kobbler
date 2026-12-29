import { compare } from 'foliate-js/epubcfi.js';
import type { ReadAlongSyncPoint } from '#lib/api/audiobooks.js';

export interface SyncMark {
	/** Seconds into the whole audiobook. */
	at: number;
	cfi: string;
}

/** Sync points on the audiobook's own clock, earliest first. */
export function syncMarks(
	points: ReadAlongSyncPoint[],
	globalFor: (fileId: string, seconds: number) => number
): SyncMark[] {
	return points
		.map((p) => ({ at: globalFor(p.audio_file_id, p.audio_seconds), cfi: p.ebook_cfi }))
		.sort((a, b) => a.at - b.at);
}

/** The mark the narrator has most recently passed, or -1 before the first. */
export function markAt(marks: SyncMark[], t: number): number {
	let lo = 0;
	let hi = marks.length - 1;
	let hit = -1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		if (marks[mid].at <= t) {
			hit = mid;
			lo = mid + 1;
		} else hi = mid - 1;
	}
	return hit;
}

/** Where the audiobook starts for the page on screen. The server only places
 *  pages at or after a sync point, so a page before the first one (title page,
 *  front matter) starts the audiobook from the top; any other unplaced page
 *  leaves the audio where it is and the page follows it. */
export function followFrom(
	position: { file_id?: string; seconds?: number } | null,
	pageCfi: string,
	points: ReadAlongSyncPoint[],
	audioFileIds: string[]
): { fileId: string; seconds: number } | undefined {
	if (position?.file_id && position.seconds != null)
		return { fileId: position.file_id, seconds: position.seconds };
	if (!pageCfi || !audioFileIds[0]) return undefined;
	const before = (p: ReadAlongSyncPoint) => {
		try {
			return compare(pageCfi, p.ebook_cfi) < 0;
		} catch {
			return false;
		}
	};
	return points.length > 0 && points.every(before)
		? { fileId: audioFileIds[0], seconds: 0 }
		: undefined;
}
