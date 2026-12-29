import { describe, expect, it } from 'vitest';
import { onTurn, type Turn } from './rotation.js';

const watching: Turn = {
	landscape: true,
	phone: true,
	playing: true,
	pip: false,
	fullscreen: false,
	byTurn: false
};

describe('onTurn', () => {
	it.each<[string, Partial<Turn>, ReturnType<typeof onTurn>]>([
		['to landscape while playing', {}, 'enter'],
		['to landscape while paused', { playing: false }, null],
		['to landscape with the picture in its own window', { pip: true }, null],
		['to landscape when full screen already', { fullscreen: true }, null],
		['something that is not a phone', { phone: false }, null],
		[
			'back, after turning went full screen',
			{ landscape: false, fullscreen: true, byTurn: true },
			'leave'
		],
		[
			'back while paused, after turning went full screen',
			{ landscape: false, fullscreen: true, byTurn: true, playing: false },
			'leave'
		],
		['back, after the button went full screen', { landscape: false, fullscreen: true }, null],
		['back, when full screen was left by hand', { landscape: false, byTurn: true }, null],
		['to portrait with nothing full screen', { landscape: false }, null]
	])('%s', (_name, patch, want) => {
		expect(onTurn({ ...watching, ...patch })).toBe(want);
	});
});
