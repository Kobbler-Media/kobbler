import type { Source } from '../guide.js';

/** A live channel on a video element, whatever brings it: a tuner with its buffer, or a provider's
 *  stream. Times are clock times in milliseconds. */
export interface LiveFeed {
	readonly source: Source;
	/** The channel asked for last. */
	readonly id: string;
	readonly error: string | null;
	/** Every tuner is taken, so there was nothing to tune with. */
	readonly busy: boolean;
	readonly playing: boolean;
	/** The channel asked for is the one on screen. */
	readonly picture: boolean;
	readonly stalled: boolean;
	/** The moment on screen, the newest there is and the oldest that can still be played; null for a
	 *  channel that cannot be rewound. */
	readonly at: { shown: number; live: number; from: number } | null;
	/** Something else took the tuner: what is saved plays, live does not move. */
	readonly held: boolean;
	/** For the failure details. */
	readonly facts: [string, string | null | undefined][];
	/** Runs while the old picture is still up. */
	onleaving: (() => void) | null;

	attach(video: HTMLVideoElement): () => void;
	tune(id: string): Promise<void>;
	retry(): Promise<void>;
	/** After a failed change: carry on with the channel that never stopped. Null when none did. */
	stay(): string | null;
	toggle(): void;
	seek(t: number): void;
	goLive(): void;
}
