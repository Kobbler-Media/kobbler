const DEBOUNCE_MS = 3000;
const PERIODIC_MS = 60_000;
const TRACK_KEY = 'kobbler-reader-track-';

export interface ProgressSave {
	progress_percent: number;
	cfi?: string;
	minutes_since_last_save?: number;
	closing?: boolean;
}

/** Whether this browser syncs its reading position for a book. Off by default
 *  so skimming a book on the web doesn't move the place a Kobo resumes from;
 *  the key is v1's, so a choice made there carries over. */
export function isTracking(
	bookId: string,
	store: Pick<Storage, 'getItem'> = localStorage
): boolean {
	try {
		return store.getItem(TRACK_KEY + bookId) === 'true';
	} catch {
		return false;
	}
}

export function setTracking(
	bookId: string,
	on: boolean,
	store: Pick<Storage, 'setItem' | 'removeItem'> = localStorage
): void {
	try {
		if (on) store.setItem(TRACK_KEY + bookId, 'true');
		else store.removeItem(TRACK_KEY + bookId);
	} catch {
		// Storage unavailable: the toggle just won't persist.
	}
}

/** Debounced plus once-a-minute progress saves; a failed save stays dirty and
 *  is retried on the next flush. */
export class ProgressTracker {
	#last = 0;
	#cfi: string | undefined;
	#dirty = false;
	#debounce: ReturnType<typeof setTimeout> | undefined;
	#periodic: ReturnType<typeof setInterval> | undefined;
	#lastSave = Date.now();

	constructor(
		private save: (p: ProgressSave) => Promise<void>,
		private onError: (e: unknown) => void = () => {}
	) {}

	start(): void {
		this.#lastSave = Date.now();
		this.#periodic = setInterval(() => void this.flush(), PERIODIC_MS);
	}

	update(percent: number, cfi?: string): void {
		this.#last = percent;
		this.#cfi = cfi;
		this.#dirty = true;
		clearTimeout(this.#debounce);
		this.#debounce = setTimeout(() => void this.flush(), DEBOUNCE_MS);
	}

	async flush(closing = false): Promise<void> {
		if (!this.#dirty && !closing) return;
		this.#dirty = false;
		const now = Date.now();
		const minutes = Math.round((now - this.#lastSave) / 60_000);
		this.#lastSave = now;
		try {
			await this.save({
				progress_percent: this.#last,
				cfi: this.#cfi,
				minutes_since_last_save: minutes > 0 ? minutes : undefined,
				closing
			});
		} catch (e) {
			this.#dirty = true;
			this.onError(e);
		}
	}

	async stop(): Promise<void> {
		clearTimeout(this.#debounce);
		clearInterval(this.#periodic);
		await this.flush(true);
	}
}
