import { expect, it } from 'vitest';
import { chapterAt, chapterCards, scrollOver } from './chapters.js';

const chapter = (index: number, title: string | null, start: number, end: number) => ({
	index,
	title,
	start_seconds: start,
	end_seconds: end
});

it('names a chapter that has no name by its number', () => {
	const cards = chapterCards(
		[chapter(0, 'Opening', 0, 100), chapter(1, null, 100, 200), chapter(2, ' ', 200, 300)],
		300
	);
	expect(cards.map((c) => c.name)).toEqual(['Opening', 'Chapter 2', 'Chapter 3']);
	expect([0, 150, 299].map((t) => chapterAt(cards, t))).toEqual([0, 1, 2]);
});

it('has nothing to show for one chapter', () => {
	expect(chapterCards([chapter(0, 'All of it', 0, 300)], 300)).toEqual([]);
	expect(chapterCards(undefined, 300)).toEqual([]);
});

it('rests a card over the button that opened the strip', () => {
	expect(scrollOver({ left: 800, width: 150 }, 600)).toBe(275);
	expect(scrollOver({ left: 0, width: 150 }, 600)).toBe(0);
});
