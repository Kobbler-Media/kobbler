import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PREVIEW_MS, Surf } from './surf.svelte.js';

const list = [2, 3, 33, 10].map((number) => ({ id: `c${number}`, number }));

function setup(current = 'c2') {
	const tune = vi.fn();
	const unknown = vi.fn();
	return {
		surf: new Surf({ list: () => list, current: () => current, tune, unknown }),
		tune,
		unknown
	};
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('Surf', () => {
	it('shows the next channel and changes to it after a second and a half', () => {
		const { surf, tune } = setup();
		surf.step(1);
		expect(surf.target?.id).toBe('c3');
		vi.advanceTimersByTime(PREVIEW_MS - 1);
		expect(tune).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(tune).toHaveBeenCalledExactlyOnceWith(list[1]);
		expect(surf.target).toBeNull();
	});

	it('moves on from the card, and the wait starts again', () => {
		const { surf, tune } = setup();
		surf.step(1);
		vi.advanceTimersByTime(1000);
		surf.step(1);
		vi.advanceTimersByTime(1000);
		expect(tune).not.toHaveBeenCalled();
		vi.advanceTimersByTime(500);
		expect(tune).toHaveBeenCalledExactlyOnceWith(list[2]);
	});

	it('stays when told to', () => {
		const { surf, tune } = setup();
		surf.step(1);
		surf.stay();
		vi.runAllTimers();
		expect(tune).not.toHaveBeenCalled();
	});

	it('goes at once when told to, and only once', () => {
		const { surf, tune } = setup();
		surf.step(-1);
		surf.watchNow();
		vi.runAllTimers();
		expect(tune).toHaveBeenCalledExactlyOnceWith(list[3]);
	});

	it('does nothing when the card comes back round to this channel', () => {
		const { surf, tune } = setup();
		surf.step(1);
		surf.step(-1);
		vi.runAllTimers();
		expect(tune).not.toHaveBeenCalled();
	});

	it('knows the rows beside the card', () => {
		const { surf } = setup();
		surf.step(1);
		expect([surf.around.above?.id, surf.around.below?.id]).toEqual(['c2', 'c33']);
	});

	it('waits for a second digit', () => {
		const { surf, tune } = setup();
		surf.digit('3');
		expect(surf.target?.id).toBe('c3');
		surf.digit('3');
		expect(surf.target?.id).toBe('c33');
		vi.runAllTimers();
		expect(tune).toHaveBeenCalledExactlyOnceWith(list[2]);
		expect(surf.typed).toBe('');
	});

	it('says when a number has no channel', () => {
		const { surf, tune, unknown } = setup();
		surf.digit('9');
		surf.digit('9');
		vi.runAllTimers();
		expect(tune).not.toHaveBeenCalled();
		expect(unknown).toHaveBeenCalledWith('99');
	});
});
