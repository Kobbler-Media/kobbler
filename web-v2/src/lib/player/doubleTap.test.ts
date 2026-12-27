import { describe, expect, it } from 'vitest';
import { isSeekTap, tapAction, tapZone, type Tap, type TapAction } from './doubleTap.js';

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

describe('tapAction', () => {
	const tap = (zone: Tap['zone'], at: number): Tap => ({ zone, at });
	const clear = { playing: true, controls: false, canSeek: true };
	it.each<[string, Tap | null, Tap, Partial<typeof clear>, TapAction]>([
		['the middle pauses', null, tap('center', 0), {}, 'toggle'],
		[
			'the middle pauses with the controls up',
			null,
			tap('center', 0),
			{ controls: true },
			'toggle'
		],
		['the middle plays', null, tap('center', 0), { playing: false }, 'toggle'],
		['a side plays when paused', null, tap('back', 0), { playing: false }, 'toggle'],
		['a side shows the controls', null, tap('forward', 0), {}, 'show'],
		['a side hides the controls', null, tap('forward', 0), { controls: true }, 'hide'],
		['a double tap in the middle counts once', tap('center', 0), tap('center', 200), {}, 'nothing'],
		['a later tap in the middle counts', tap('center', 0), tap('center', 400), {}, 'toggle'],
		['a double tap on a side seeks', tap('back', 0), tap('back', 200), { playing: false }, 'seek'],
		['nothing to seek in', tap('back', 0), tap('back', 200), { canSeek: false }, 'show']
	])('%s', (_name, prev, next, state, want) => {
		expect(tapAction(prev, next, { ...clear, ...state })).toBe(want);
	});
});
