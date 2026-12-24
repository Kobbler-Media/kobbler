import type { VideoChapter } from '#lib/api/types.js';
import { sections } from './timeline.js';

export interface Chapter {
	index: number;
	start: number;
	end: number;
	name: string;
}

/** The chapters worth a strip of cards: none for a file with one, or with none. */
export function chapterCards(chapters: VideoChapter[] | undefined, duration: number): Chapter[] {
	const list = sections(chapters, duration);
	if (list.length < 2) return [];
	return list.map((s, index) => ({
		index,
		start: s.start,
		end: s.end,
		name: s.title?.trim() || `Chapter ${index + 1}`
	}));
}

export function chapterAt(chapters: Chapter[], position: number): number {
	return Math.max(
		0,
		chapters.findLastIndex((c) => c.start <= position)
	);
}

/** How far to scroll so a card's middle comes to rest over a point of the strip. */
export function scrollOver(card: { left: number; width: number }, over: number): number {
	return Math.max(0, card.left + card.width / 2 - over);
}
