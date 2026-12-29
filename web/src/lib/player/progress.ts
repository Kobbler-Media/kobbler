const SAVE_EVERY_MS = 30_000;
const WATCHED_FRACTION = 0.9;

export interface ProgressDeps {
	save: (seconds: number) => Promise<unknown>;
	/** A save that must outlive the page (fetch keepalive). */
	saveOnExit: (seconds: number) => void;
	markWatched: () => Promise<unknown>;
	position: () => number;
	duration: () => number;
	paused: () => boolean;
	window: EventTarget;
	document: EventTarget & { visibilityState: string };
	/** Where this player opened: the server already holds it. */
	baseline: number;
}

export interface ProgressReporter {
	flush: () => Promise<void>;
	/** While a cross-device offer is open this player's position may be the stale one. */
	suspend: (on: boolean) => void;
	rebase: (seconds: number) => void;
	/** The viewer is done with this title, wherever its credits begin. */
	finish: () => Promise<void>;
	stop: () => void;
}

export function createProgressReporter(d: ProgressDeps): ProgressReporter {
	let last = Math.floor(d.baseline);
	let watched = false;
	let suspended = false;
	let stopped = false;

	const due = (): number | null => {
		if (stopped || suspended) return null;
		const pos = Math.floor(d.position());
		return pos > 0 && Math.abs(pos - last) > 1 ? pos : null;
	};

	const flush = async () => {
		const pos = due();
		if (pos === null) return;
		const before = last;
		last = pos;
		await d.save(pos).catch(() => {
			if (last === pos) last = before;
		});
	};

	const finish = async () => {
		if (stopped || suspended || watched) return;
		watched = true;
		await d.markWatched().catch(() => (watched = false));
	};

	const checkWatched = async () => {
		const dur = d.duration();
		if (dur > 0 && d.position() / dur >= WATCHED_FRACTION) await finish();
	};

	const exit = () => {
		const pos = due();
		if (pos === null) return;
		last = pos;
		d.saveOnExit(pos);
	};
	const onVisibility = () => {
		if (d.document.visibilityState === 'hidden') exit();
	};

	const timer = setInterval(() => {
		void flush();
		void checkWatched();
	}, SAVE_EVERY_MS);
	d.window.addEventListener('pagehide', exit);
	d.document.addEventListener('visibilitychange', onVisibility);

	return {
		flush,
		suspend: (on) => (suspended = on),
		rebase: (seconds) => {
			last = Math.floor(seconds);
			watched = false;
		},
		finish,
		stop: () => {
			stopped = true;
			clearInterval(timer);
			d.window.removeEventListener('pagehide', exit);
			d.document.removeEventListener('visibilitychange', onVisibility);
		}
	};
}
