import { getReadAlongData, listAudioFiles } from '#lib/api/audiobooks.js';
import { getSyncPosition } from '#lib/api/voices.js';
import type { Book } from '#lib/api/types.js';
import { playerBook, playerFiles } from '#lib/audiobook/start.js';
import { audio } from '#lib/state/audio.svelte.js';
import { followError } from './errors.js';
import { followFrom, markAt, syncMarks, type SyncMark } from './follow.js';

export interface FollowingPage {
	/** Light the text from one sync point to the next, turning to it if needed. */
	markSpan(cfi: string, next: string | undefined): void;
	clear(): void;
}

/** Plays the book's audiobook and keeps the page on what the narrator is saying,
 *  using the sync points matched between the two. */
export class FollowAudio {
	on = $state(false);
	starting = $state(false);
	#marks: SyncMark[] = [];
	#shown = -1;
	#stopEffects: () => void;

	constructor(
		private page: FollowingPage,
		private book: Book
	) {
		this.#stopEffects = $effect.root(() => {
			$effect(() => {
				if (!this.on || audio.book?.id !== this.book.id) return;
				const i = markAt(this.#marks, audio.globalTime);
				if (i < 0 || i === this.#shown) return;
				this.#shown = i;
				this.page.markSpan(this.#marks[i].cfi, this.#marks[i + 1]?.cfi);
			});
		});
	}

	/** Starts the audiobook from the page on screen. Resolves to a reason it can't. */
	async start(cfi: string): Promise<string | null> {
		this.starting = true;
		try {
			const [data, position] = await Promise.all([
				getReadAlongData(this.book.id),
				cfi ? getSyncPosition(this.book.id, { from: 'ebook', cfi }) : Promise.resolve(null)
			]);
			if (data.sync_points.length === 0) return "The audiobook isn't matched to this ebook yet.";
			const at = followFrom(position, cfi, data.sync_points, data.audio_file_ids);
			if (audio.book?.id === this.book.id) {
				if (at) audio.seekFile(at.fileId, at.seconds);
				await audio.play();
			} else {
				const files = playerFiles(await listAudioFiles(this.book.id));
				await audio.load(playerBook(this.book), files, { at });
			}
			if (audio.error) return audio.error;
			this.#marks = syncMarks(data.sync_points, (f, s) => audio.globalFor(f, s));
			this.#shown = -1;
			this.on = true;
			return null;
		} catch (e) {
			return followError(e);
		} finally {
			this.starting = false;
		}
	}

	/** Stop pauses the audiobook too; closing the reader leaves it playing in the mini player. */
	stop(pause = true): void {
		if (!this.on) return;
		this.on = false;
		this.#shown = -1;
		if (pause) audio.pause();
		this.page.clear();
	}

	dispose(): void {
		this.stop(false);
		this.#stopEffects();
	}
}
