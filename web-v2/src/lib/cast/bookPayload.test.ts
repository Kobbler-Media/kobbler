import { describe, expect, it } from 'vitest';
import type { UnifiedChapter } from '#lib/api/types.js';
import { bookPayload, type CastableBook } from './bookPayload.js';

const chapter = (id: string, file_id: string, start: number, end: number): UnifiedChapter => ({
	id,
	chapter_index: Number(id),
	title: `Chapter ${id}`,
	start_seconds: start,
	end_seconds: end,
	file_id,
	file_path: '',
	global_start_seconds: 0,
	global_end_seconds: 0,
	source: 'embedded'
});

const book: CastableBook = {
	book: { id: 'b1', title: 'Treehouse', author: 'Andy', narrator: null, cover: '/covers/b1.jpg' },
	files: [
		{ id: 'f1', duration: 600 },
		{ id: 'f2', duration: 900 }
	],
	index: 1,
	time: 42.5,
	rate: 1.25,
	total: 1500,
	visibleChapters: [
		chapter('0', 'f1', 0, 600),
		chapter('1', 'gone', 0, 10),
		chapter('2', 'f2', 0, 900)
	]
};
const by = { baseUrl: 'https://kob', token: 'tok', autoplay: false };

describe('bookPayload', () => {
	it('hands over the whole book from the place it is at', () => {
		expect(bookPayload(book, by)).toEqual({
			baseUrl: 'https://kob',
			token: 'tok',
			bookId: 'b1',
			fileIds: ['f1', 'f2'],
			fileDurations: [600, 900],
			currentFileIndex: 1,
			currentTime: 42.5,
			duration: 1500,
			chapters: [
				{ index: 0, fileIndex: 0, title: 'Chapter 0', startSeconds: 0, endSeconds: 600 },
				{ index: 2, fileIndex: 1, title: 'Chapter 2', startSeconds: 0, endSeconds: 900 }
			],
			playbackRate: 1.25,
			autoplay: false,
			metadata: { title: 'Treehouse', author: 'Andy', coverUrl: 'https://kob/covers/b1.jpg' }
		});
	});

	it('leaves out an author and cover the book does not have', () => {
		const bare = { ...book, book: { ...book.book, author: null, cover: null } };
		expect(bookPayload(bare, by).metadata).toEqual({ title: 'Treehouse' });
	});
});
