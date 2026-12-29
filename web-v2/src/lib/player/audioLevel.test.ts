import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { closeSound, levelSound } from './audioLevel.js';

const captured = new Set<object>();
const close = vi.fn(async () => {});
const gains: { gain: { value: number } }[] = [];
const node = () => ({ connect: () => {} });

beforeEach(() => {
	captured.clear();
	close.mockClear();
	gains.length = 0;
	class Context {
		destination = {};
		close = close;
		createMediaElementSource(video: object) {
			if (captured.has(video)) throw new Error('already captured');
			captured.add(video);
			return node();
		}
		createGain() {
			const g = { ...node(), gain: { value: 1 } };
			gains.push(g);
			return g;
		}
		createDynamicsCompressor() {
			const names = ['threshold', 'knee', 'ratio', 'attack', 'release'];
			return { ...node(), ...Object.fromEntries(names.map((n) => [n, { value: 0 }])) };
		}
	}
	vi.stubGlobal('AudioContext', Context);
});
afterEach(() => vi.unstubAllGlobals());

const video = () => ({}) as HTMLVideoElement;

it('levels each title that plays on one element', () => {
	const v = video();
	levelSound(v, { lufs: -30 }, true);
	const loud = gains[0].gain.value;
	expect(loud).toBeGreaterThan(1);
	levelSound(v, { lufs: -10 }, true);
	expect(gains[0].gain.value).toBeLessThan(1);
	levelSound(v, {}, true);
	expect(gains[0].gain.value).toBe(1);
	expect(gains).toHaveLength(1);
	expect(close).not.toHaveBeenCalled();
});

it('leaves an element alone until a level is known, and closes with it', () => {
	const v = video();
	levelSound(v, {}, true);
	expect(gains).toHaveLength(0);
	levelSound(v, { lufs: -30 }, true);
	closeSound(v);
	expect(close).toHaveBeenCalledOnce();
});
