import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { createProgressReporter, type ProgressDeps } from './progress.js';

class Target extends EventTarget {
	visibilityState = 'visible';
	fire(type: string) {
		this.dispatchEvent(new Event(type));
	}
}

let win: Target;
let doc: Target;
let position: number;
let d: ProgressDeps & {
	save: Mock<(s: number) => Promise<void>>;
	saveOnExit: Mock<(s: number) => void>;
	markWatched: Mock<() => Promise<void>>;
};

beforeEach(() => {
	vi.useFakeTimers();
	win = new Target();
	doc = new Target();
	position = 0;
	d = {
		save: vi.fn(async (_s: number) => {}),
		saveOnExit: vi.fn((_s: number) => {}),
		markWatched: vi.fn(async () => {}),
		position: () => position,
		duration: () => 1800,
		paused: () => false,
		window: win,
		document: doc,
		baseline: 1300
	};
});
afterEach(() => vi.useRealTimers());

describe('progress reporter (#19)', () => {
	it('saves every 30 s, skipping a position the server already has', async () => {
		const r = createProgressReporter(d);
		position = 1300;
		await vi.advanceTimersByTimeAsync(30_000);
		expect(d.save).not.toHaveBeenCalled();
		position = 1340;
		await vi.advanceTimersByTimeAsync(30_000);
		expect(d.save).toHaveBeenCalledWith(1340);
		r.stop();
	});

	it('flushes with keepalive when the page goes away', () => {
		const r = createProgressReporter(d);
		position = 1312.7;
		win.fire('pagehide');
		expect(d.saveOnExit).toHaveBeenCalledWith(1312);
		r.stop();
	});

	it('flushes when the tab is hidden', () => {
		const r = createProgressReporter(d);
		position = 1400;
		doc.visibilityState = 'hidden';
		doc.fire('visibilitychange');
		expect(d.saveOnExit).toHaveBeenCalledWith(1400);
		r.stop();
	});

	it('marks watched once past 90%', async () => {
		const r = createProgressReporter(d);
		position = 1700;
		await vi.advanceTimersByTimeAsync(30_000);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(d.markWatched).toHaveBeenCalledTimes(1);
		r.stop();
	});

	it('marks watched when the viewer finishes at the credits, and only once', async () => {
		const r = createProgressReporter(d);
		position = 1500;
		await r.finish();
		position = 1790;
		await vi.advanceTimersByTimeAsync(30_000);
		expect(d.markWatched).toHaveBeenCalledOnce();
		r.stop();
	});

	it('stop clears its timer and listeners', async () => {
		const r = createProgressReporter(d);
		r.stop();
		position = 1500;
		await vi.advanceTimersByTimeAsync(120_000);
		win.fire('pagehide');
		expect(d.save).not.toHaveBeenCalled();
		expect(d.saveOnExit).not.toHaveBeenCalled();
	});

	it('holds while suspended (another device has a newer position on offer)', async () => {
		const r = createProgressReporter(d);
		r.suspend(true);
		position = 1500;
		await vi.advanceTimersByTimeAsync(30_000);
		win.fire('pagehide');
		expect(d.save).not.toHaveBeenCalled();
		expect(d.saveOnExit).not.toHaveBeenCalled();
		r.suspend(false);
		await r.flush();
		expect(d.save).toHaveBeenCalledWith(1500);
		r.stop();
	});

	it('a save that failed is not taken as saved: leaving afterwards still sends it', async () => {
		const r = createProgressReporter(d);
		d.save.mockRejectedValueOnce(new Error('offline'));
		position = 1500;
		await r.flush();
		win.fire('pagehide');
		expect(d.saveOnExit).toHaveBeenCalledWith(1500);
		r.stop();
	});

	it('a watched mark that failed is tried again on the next tick', async () => {
		const r = createProgressReporter(d);
		d.markWatched.mockRejectedValueOnce(new Error('offline'));
		position = 1700;
		await vi.advanceTimersByTimeAsync(30_000);
		await vi.advanceTimersByTimeAsync(30_000);
		expect(d.markWatched).toHaveBeenCalledTimes(2);
		r.stop();
	});

	it('rebase moves the baseline for a new title', async () => {
		const r = createProgressReporter(d);
		r.rebase(0);
		position = 1300;
		await r.flush();
		expect(d.save).toHaveBeenCalledWith(1300);
		r.stop();
	});
});
