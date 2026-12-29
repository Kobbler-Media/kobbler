import { pollThumbnailsVtt } from './thumbnailPoll.js';
import { findThumbnailAtTime, parseVttThumbnails, type ThumbnailEntry } from './thumbnails.js';

/** The preview pictures of what is playing, shared by the bar, the chapters and the skip editor. */
export class Thumbs {
	entries = $state.raw<ThumbnailEntry[]>([]);

	/** Call while a component initialises. */
	constructor(url: () => string | null | undefined) {
		$effect(() => {
			const from = url();
			this.entries = [];
			if (!from) return;
			return pollThumbnailsVtt(from, (vtt) => (this.entries = parseVttThumbnails(vtt, from)));
		});
	}

	at(t: number): ThumbnailEntry | null {
		return findThumbnailAtTime(this.entries, t);
	}
}
