import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIdle } from './idle.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('controls idle timer', () => {
	it('hides after 3 s of quiet and shows again on activity', () => {
		const seen: boolean[] = [];
		const idle = createIdle(3000, (v) => seen.push(v));
		vi.advanceTimersByTime(2999);
		expect(seen).toEqual([]);
		vi.advanceTimersByTime(1);
		expect(seen).toEqual([false]);
		idle.poke();
		expect(seen).toEqual([false, true]);
		idle.stop();
	});

	it('never hides while held by focus, hover or a panel', () => {
		const seen: boolean[] = [];
		const idle = createIdle(3000, (v) => seen.push(v));
		idle.hold('focus', true);
		idle.hold('hover', true);
		vi.advanceTimersByTime(10_000);
		expect(seen).toEqual([]);
		idle.hold('focus', false);
		vi.advanceTimersByTime(10_000);
		expect(seen).toEqual([]);
		idle.hold('hover', false);
		vi.advanceTimersByTime(3000);
		expect(seen).toEqual([false]);
		idle.stop();
	});

	it('hides at once when asked, unless held', () => {
		const seen: boolean[] = [];
		const idle = createIdle(3000, (v) => seen.push(v));
		idle.hold('paused', true);
		idle.hide();
		expect(seen).toEqual([]);
		idle.hold('paused', false);
		idle.hide();
		expect(seen).toEqual([false]);
		idle.stop();
	});

	it('stop leaves no timer behind', () => {
		const onVisible = vi.fn();
		const idle = createIdle(3000, onVisible);
		idle.stop();
		vi.advanceTimersByTime(10_000);
		expect(onVisible).not.toHaveBeenCalled();
	});
});
