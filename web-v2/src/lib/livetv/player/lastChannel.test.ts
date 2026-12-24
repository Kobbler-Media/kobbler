import { beforeEach, expect, it } from 'vitest';
import { lastChannel, noteChannel } from './lastChannel.js';

let saved: Map<string, string>;
const store = {
	getItem: (k: string) => saved.get(k) ?? null,
	setItem: (k: string, v: string) => void saved.set(k, v)
};
beforeEach(() => (saved = new Map()));

it('goes back and forth between two channels', () => {
	noteChannel('tuner', 'abc', store);
	noteChannel('tuner', 'sbs', store);
	expect(lastChannel('tuner', 'sbs', store)).toBe('abc');
	noteChannel('tuner', 'abc', store);
	expect(lastChannel('tuner', 'abc', store)).toBe('sbs');
});

it('is not lost by playing the same channel again', () => {
	for (const id of ['abc', 'sbs', 'sbs']) noteChannel('tuner', id, store);
	expect(lastChannel('tuner', 'sbs', store)).toBe('abc');
});

it('offers the channel watched last time before the new one has started', () => {
	noteChannel('tuner', 'abc', store);
	expect(lastChannel('tuner', 'sbs', store)).toBe('abc');
});

it('keeps antenna and IPTV apart, and starts with none', () => {
	noteChannel('iptv', 'tnt', store);
	expect(lastChannel('tuner', 'abc', store)).toBeNull();
	expect(lastChannel('iptv', 'tnt', store)).toBeNull();
});

it('reads a damaged value as nothing', () => {
	saved.set('kobbler-last-channel:tuner', '{oops');
	expect(lastChannel('tuner', 'abc', store)).toBeNull();
});
