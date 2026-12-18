import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isTracking, ProgressTracker, setTracking, type ProgressSave } from './progress.js';

function memStore() {
	const m = new Map<string, string>();
	return {
		getItem: (k: string) => m.get(k) ?? null,
		setItem: (k: string, v: string) => void m.set(k, v),
		removeItem: (k: string) => void m.delete(k)
	};
}

describe('tracking toggle', () => {
	it('defaults off and persists per book', () => {
		const s = memStore();
		expect(isTracking('b1', s)).toBe(false);
		setTracking('b1', true, s);
		expect(isTracking('b1', s)).toBe(true);
		expect(isTracking('b2', s)).toBe(false);
		setTracking('b1', false, s);
		expect(isTracking('b1', s)).toBe(false);
	});
	it('treats a throwing store as off', () => {
		const bad = {
			getItem: () => {
				throw new Error('denied');
			}
		};
		expect(isTracking('b1', bad)).toBe(false);
	});
});

describe('ProgressTracker', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('debounces page turns into one save', async () => {
		const saves: ProgressSave[] = [];
		const t = new ProgressTracker(async (p) => void saves.push(p));
		t.start();
		t.update(10, 'cfi-a');
		t.update(11, 'cfi-b');
		await vi.advanceTimersByTimeAsync(3000);
		expect(saves).toEqual([
			{ progress_percent: 11, cfi: 'cfi-b', minutes_since_last_save: undefined, closing: false }
		]);
		await t.stop();
	});

	it('does not save when nothing changed, except when closing', async () => {
		const save = vi.fn(async () => {});
		const t = new ProgressTracker(save);
		t.start();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(save).not.toHaveBeenCalled();
		await t.stop();
		expect(save).toHaveBeenCalledWith(
			expect.objectContaining({ closing: true, minutes_since_last_save: 1 })
		);
	});

	it('retries a failed save and reports the error', async () => {
		const errors: unknown[] = [];
		let fail = true;
		const save = vi.fn(async () => {
			if (fail) throw new Error('offline');
		});
		const t = new ProgressTracker(save, (e) => errors.push(e));
		t.update(50);
		await t.flush();
		expect(errors).toHaveLength(1);
		fail = false;
		await t.flush();
		expect(save).toHaveBeenCalledTimes(2);
		await t.flush();
		expect(save).toHaveBeenCalledTimes(2);
	});
});
