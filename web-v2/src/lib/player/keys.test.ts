import { describe, expect, it } from 'vitest';
import { keyAction } from './keys.js';

const el = (tagName: string, type = '') => ({ tagName, type }) as unknown as EventTarget;
const k = (
	key: string,
	mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {},
	target: EventTarget | null = null
) => keyAction({ key, ctrlKey: false, metaKey: false, altKey: false, target, ...mods });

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
});
