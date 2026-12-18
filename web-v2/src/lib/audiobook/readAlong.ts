import type { ReadAlongTranscriptSegment } from '#lib/api/audiobooks.js';

/** Index of the segment being spoken, or -1. Segments are in book order, so a
 *  binary search over the playing file's run keeps this cheap at 50k lines. */
export function activeSegment(
	segs: ReadAlongTranscriptSegment[],
	fileId: string | null,
	t: number
): number {
	if (!fileId) return -1;
	let lo = segs.findIndex((s) => s.file_id === fileId);
	if (lo < 0) return -1;
	let hi = lo;
	while (hi + 1 < segs.length && segs[hi + 1].file_id === fileId) hi++;
	let hit = -1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		if (segs[mid].start_seconds <= t) {
			hit = mid;
			lo = mid + 1;
		} else hi = mid - 1;
	}
	return hit >= 0 && t < segs[hit].end_seconds + 1.5 ? hit : -1;
}

export interface Paragraph {
	/** The chapter title when this paragraph opens a chapter. */
	heading: string | null;
	from: number;
	to: number;
}

const PAUSE = 2;
const MAX_LINES = 6;
// Chapter marks and transcript lines come from different tools, so a line a
// moment before its chapter's mark still opens it.
const MARK_SLACK = 0.25;

/** Groups transcript lines into reader paragraphs: a new one at each chapter,
 *  after a pause, or every few lines. Times are on the whole-book timeline and
 *  both lists are in order. */
export function paragraphs(
	lines: { start: number; end: number }[],
	chapters: { title: string | null; start: number }[]
): Paragraph[] {
	const out: Paragraph[] = [];
	let c = -1;
	let shown = -1;
	for (let i = 0; i < lines.length; i++) {
		while (c + 1 < chapters.length && chapters[c + 1].start <= lines[i].start + MARK_SLACK) c++;
		const last = out.at(-1);
		const newChapter = c !== shown;
		if (
			!last ||
			newChapter ||
			lines[i].start - lines[i - 1].end > PAUSE ||
			last.to - last.from >= MAX_LINES
		) {
			out.push({
				heading: newChapter ? (chapters[c].title ?? `Chapter ${c + 1}`) : null,
				from: i,
				to: i + 1
			});
			shown = c;
		} else last.to = i + 1;
	}
	return out;
}

/** Index of the last line that has started by `t`, so everything before it
 *  has been heard. -1 before the first. */
export function lastReached(starts: number[], t: number): number {
	let lo = 0;
	let hi = starts.length - 1;
	let hit = -1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		if (starts[mid] <= t) {
			hit = mid;
			lo = mid + 1;
		} else hi = mid - 1;
	}
	return hit;
}

const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

/** Input that means the listener is reading elsewhere in the text, so it stops following the voice. */
export function scrollsByHand(e: { type: string; key?: string }): boolean {
	return (
		e.type === 'wheel' ||
		e.type === 'touchmove' ||
		(e.type === 'keydown' && SCROLL_KEYS.has(e.key ?? ''))
	);
}
