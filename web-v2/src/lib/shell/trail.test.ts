import { describe, expect, it } from 'vitest';
import { EMPTY, previous, step, type Step } from './trail.js';

const walk = (...steps: Step[]) => steps.reduce(step, EMPTY);
const enter = (path: string): Step => ({ type: 'enter', path });
const to = (path: string): Step => ({ type: 'link', path });
const pop = (path: string, delta: number): Step => ({ type: 'popstate', path, delta });

describe('trail', () => {
	it.each([
		['a fresh tab has nothing behind it', [enter('/tv/1')], undefined],
		['a link leaves the last page behind', [enter('/tv/1'), to('/e/1')], '/tv/1'],
		[
			'a new season on the same page is not a new page',
			[enter('/'), to('/tv/1'), { type: 'goto', path: '/tv/1' }, to('/e/1')],
			'/tv/1'
		],
		[
			'coming back from the player keeps what was behind the episode',
			[enter('/tv/1'), to('/e/1'), to('/play/e/1'), pop('/e/1', -1)],
			'/tv/1'
		],
		[
			'the player moving through episodes adds nothing behind you',
			[enter('/tv/1'), to('/e/1'), to('/play/e/1'), to('/play/e/2'), pop('/e/1', -1)],
			'/tv/1'
		],
		[
			'going back drops the page you left',
			[enter('/'), to('/tv/1'), pop('/', -1), to('/m/1')],
			'/'
		],
		['history from before a reload is unknown', [enter('/e/1'), pop('/tv/1', -1)], undefined]
	] as [string, Step[], string | undefined][])('%s', (_, steps, want) => {
		expect(previous(walk(...steps))).toBe(want);
	});
});
