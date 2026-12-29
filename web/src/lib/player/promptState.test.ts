import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Offer } from './prompt.js';
import { PromptState } from './promptState.svelte.js';

const skip: Offer = { kind: 'skip', id: 'intro:60', label: 'Skip intro', extra: null, to: 120 };
const next: Offer = { kind: 'next', id: 'credits:2900', atEnd: false, seconds: 10 };
const watching = { controls: false, playing: true };
const controls = { controls: true, playing: true };

let onNext: ReturnType<typeof vi.fn<() => void>>;
let p: PromptState;
beforeEach(() => {
	vi.useFakeTimers();
	onNext = vi.fn<() => void>();
	p = new PromptState(onNext);
});
afterEach(() => vi.useRealTimers());

describe('a skip prompt', () => {
	it('fades after ten seconds and comes back with the controls', () => {
		p.update(skip, watching);
		vi.advanceTimersByTime(9_999);
		expect(p.faded).toBe(false);
		vi.advanceTimersByTime(1);
		expect(p.faded).toBe(true);
		p.update(skip, watching);
		expect(p.faded).toBe(true);
		p.update(skip, controls);
		expect(p.faded).toBe(false);
	});

	it('gets its full ten seconds however often the position moves', () => {
		p.update(skip, watching);
		vi.advanceTimersByTime(6_000);
		p.update({ ...skip }, watching);
		vi.advanceTimersByTime(4_000);
		expect(p.faded).toBe(true);
	});

	it('stays away once dismissed, until another part', () => {
		p.update(skip, watching);
		p.dismiss();
		p.update(skip, controls);
		expect(p.offer).toBeNull();
		p.update({ ...skip, id: 'recap:5' }, watching);
		expect(p.offer?.id).toBe('recap:5');
	});

	it('is offered again after leaving the part and coming back', () => {
		p.update(skip, watching);
		p.dismiss();
		p.update(null, watching);
		p.update(skip, watching);
		expect(p.offer).toEqual(skip);
	});
});

describe('the next episode', () => {
	it('starts after counting ten seconds', () => {
		p.update(next, watching);
		expect(p.countdown).toBe(10);
		vi.advanceTimersByTime(4_000);
		p.update(next, watching);
		expect(p.countdown).toBe(6);
		vi.advanceTimersByTime(6_000);
		expect(onNext).toHaveBeenCalledOnce();
	});

	it('stops counting for good when the controls open', () => {
		p.update(next, watching);
		vi.advanceTimersByTime(3_000);
		p.update(next, controls);
		p.update(next, watching);
		vi.advanceTimersByTime(60_000);
		expect(p.countdown).toBeNull();
		expect(onNext).not.toHaveBeenCalled();
	});

	it('does not count when the controls were already open', () => {
		p.update(next, controls);
		vi.advanceTimersByTime(60_000);
		expect(onNext).not.toHaveBeenCalled();
	});

	it('is called off by watching the credits', () => {
		p.update(next, watching);
		p.dismiss();
		vi.advanceTimersByTime(60_000);
		expect(onNext).not.toHaveBeenCalled();
	});

	it('waits without counting or fading when it only says what is coming', () => {
		p.update({ ...next, id: 'near', seconds: null }, watching);
		vi.advanceTimersByTime(60_000);
		expect([p.countdown, p.faded, p.offer?.id]).toEqual([null, false, 'near']);
		expect(onNext).not.toHaveBeenCalled();
		p.update({ ...next, id: 'end', atEnd: true, seconds: 8 }, { controls: false, playing: false });
		expect(p.countdown).toBe(8);
	});

	it('counts at the end of the file, where nothing plays', () => {
		p.update({ ...next, id: 'end', atEnd: true, seconds: 8 }, { controls: false, playing: false });
		vi.advanceTimersByTime(8_000);
		expect(onNext).toHaveBeenCalledOnce();
	});
});

it('says what was skipped, then goes quiet, and does not offer that part', () => {
	p.settle('ad_break:600');
	p.say('Skipped 4 min of ads', 600);
	p.update({ ...skip, id: 'ad_break:600' }, watching);
	expect([p.note?.back, p.offer]).toEqual([600, null]);
	vi.advanceTimersByTime(10_000);
	expect(p.note).toBeNull();
});
