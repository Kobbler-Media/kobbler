import type { UnifiedChapter } from '#lib/api/types.js';
import type { PlayerBook, PlayerFile } from '#lib/state/audio.svelte.js';
import type { InitAudiobookPayload } from './messages.js';
import { qualify } from './payload.js';

export interface CastableBook {
	book: PlayerBook;
	files: PlayerFile[];
	index: number;
	time: number;
	rate: number;
	total: number;
	visibleChapters: UnifiedChapter[];
}

/** Chapter times stay within their file: the receiver plays one file at a time. */
export function bookPayload(
	b: CastableBook,
	by: Pick<InitAudiobookPayload, 'baseUrl' | 'token' | 'autoplay'>
): InitAudiobookPayload {
	return {
		...by,
		bookId: b.book.id,
		fileIds: b.files.map((f) => f.id),
		fileDurations: b.files.map((f) => f.duration),
		currentFileIndex: b.index,
		currentTime: b.time,
		duration: b.total,
		chapters: b.visibleChapters.flatMap((c) => {
			const fileIndex = b.files.findIndex((f) => f.id === c.file_id);
			if (fileIndex < 0) return [];
			return {
				index: c.chapter_index,
				fileIndex,
				title: c.title,
				startSeconds: c.start_seconds,
				endSeconds: c.end_seconds
			};
		}),
		playbackRate: b.rate,
		metadata: {
			title: b.book.title,
			author: b.book.author ?? undefined,
			coverUrl: qualify(by.baseUrl, b.book.cover) ?? undefined
		}
	};
}
