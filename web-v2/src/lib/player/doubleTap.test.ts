import { describe, expect, it } from 'vitest';
import { isPauseTap, isSeekTap, tapZone, type Tap } from './doubleTap.js';

describe('tapZone', () => {
	it.each([
		[10, 390, 'back'],
		[195, 390, 'center'],
		[380, 390, 'forward'],
		[10, 0, 'center']
	])('x=%d of %d is %s', (x, w, want) => {
		expect(tapZone(x, w)).toBe(want);
	});
});

describe('isSeekTap', () => {
	const tap = (zone: Tap['zone'], at: number): Tap => ({ zone, at });
	it.each<[string, Tap | null, Tap, boolean]>([
		['a lone tap', null, tap('back', 0), false],
		['a quick second tap on the same side', tap('back', 0), tap('back', 250), true],
		['a slow second tap', tap('back', 0), tap('back', 400), false],
		['a second tap on the other side', tap('back', 0), tap('forward', 100), false],
		['two taps in the middle', tap('center', 0), tap('center', 100), false]
	])('%s', (_name, prev, next, want) => {
		expect(isSeekTap(prev, next)).toBe(want);
	});
});

it('pauses on two quick taps in the middle, and nowhere else', () => {
	expect(isPauseTap({ zone: 'center', at: 0 }, { zone: 'center', at: 200 })).toBe(true);
	expect(isPauseTap({ zone: 'center', at: 0 }, { zone: 'center', at: 400 })).toBe(false);
	expect(isPauseTap({ zone: 'back', at: 0 }, { zone: 'back', at: 200 })).toBe(false);
});
