import { describe, expect, it } from 'vitest';
import { keyAction, type KeyInput } from './keys.js';

const el = (tagName: string, type = '') => ({ tagName, type }) as unknown as EventTarget;
const k = (
	key: string,
	mods: Partial<Omit<KeyInput, 'key' | 'target'>> = {},
	target: EventTarget | null = null,
	context: Parameters<typeof keyAction>[1] = {}
) => keyAction({ key, ctrlKey: false, metaKey: false, altKey: false, target, ...mods }, context);

describe('keyAction (#20)', () => {
	it.each([
		[' ', 'toggle'],
		['k', 'toggle'],
		['ArrowLeft', 'back'],
		['ArrowRight', 'forward'],
		['ArrowUp', 'volumeUp'],
		['f', 'fullscreen'],
		['m', 'mute'],
		['c', 'subtitles'],
		['Escape', 'close'],
		['s', 'skip'],
		['e', 'episodes'],
		['Home', 'start'],
		['MediaTrackNext', 'next'],
		['n', null],
		['PageUp', null],
		['x', null]
	])('%s', (key, want) => {
		expect(k(key)).toBe(want);
	});

	it.each([
		['f', { ctrlKey: true }],
		['r', { ctrlKey: true }],
		['l', { metaKey: true }],
		['ArrowLeft', { altKey: true }]
	])('leaves %s with %j to the browser', (key, mods) => {
		expect(k(key, mods)).toBeNull();
	});

	it('does not steal typing', () => {
		expect(k('f', {}, el('INPUT', 'text'))).toBeNull();
		expect(k(' ', {}, el('TEXTAREA'))).toBeNull();
		expect(
			k('m', {}, { tagName: 'DIV', isContentEditable: true } as unknown as EventTarget)
		).toBeNull();
	});

	it('lets space press a focused button and arrows move a slider', () => {
		expect(k(' ', {}, el('BUTTON'))).toBeNull();
		expect(k('ArrowLeft', {}, el('INPUT', 'range'))).toBeNull();
		expect(k('f', {}, el('BUTTON'))).toBe('fullscreen');
	});

	it.each([
		['N', 'next'],
		['P', 'previous'],
		['ArrowLeft', 'backMinute'],
		['ArrowRight', 'forwardMinute']
	])('Shift and %s', (key, want) => {
		expect(k(key, { shiftKey: true })).toBe(want);
	});

	it('leaves arrows to an open list, volume included', () => {
		for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Home'])
			expect(k(key, {}, null, { open: true })).toBeNull();
		expect(k('Escape', {}, null, { open: true })).toBe('close');
		expect(k('m', {}, null, { open: true })).toBe('mute');
	});

	it.each([
		['PageUp', 'channelUp'],
		['PageDown', 'channelDown'],
		['Backspace', 'lastChannel'],
		['g', 'channels'],
		['r', 'record'],
		['s', null],
		['Home', null]
	])('on live TV %s', (key, want) => {
		expect(k(key, {}, null, { live: true })).toBe(want);
	});
});
