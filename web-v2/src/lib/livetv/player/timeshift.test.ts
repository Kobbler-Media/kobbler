import { describe, expect, it } from 'vitest';
import type { LivetvChannel } from '#lib/api/types.js';
import { behindLabel, channelLabel, clampSeek, neighbour, programmeStartAt } from './timeshift.js';

const ch = (id: string) => ({ id, name: id, lcn: null }) as unknown as LivetvChannel;
const list = [ch('a'), ch('b'), ch('c')];

describe('behindLabel', () => {
	it.each([
		[0, ''],
		[5.9, ''],
		[6, '6 sec behind'],
		[89, '89 sec behind'],
		[90, '2 min behind'],
		[600, '10 min behind']
	])('%s s', (s, want) => expect(behindLabel(s)).toBe(want));
});

describe('neighbour', () => {
	it.each([
		['a', 1, 'b'],
		['c', 1, 'a'],
		['a', -1, 'c'],
		['missing', 1, 'a']
	])('%s %s', (id, d, want) => expect(neighbour(list, id as string, d as number)?.id).toBe(want));

	it('has nowhere to go with one channel', () => expect(neighbour([ch('a')], 'a', 1)).toBeNull());
});

describe('clampSeek', () => {
	it.each([
		[-5, 0],
		[50, 50],
		[500, 120]
	])('%s', (t, want) => expect(clampSeek(t, 0, 120)).toBe(want));
});

describe('programmeStartAt', () => {
	const start = Date.parse('2026-12-17T10:00:00Z');
	it.each([
		['programme began after tune-in', '2026-12-17T10:05:00Z', 0, 300],
		['programme began before tune-in', '2026-12-17T09:30:00Z', 0, null],
		['a second before the buffer still counts', '2026-12-17T09:59:59Z', 0, 0],
		['no programme', null, 0, null]
	])('%s', (_l, at, avail, want) => expect(programmeStartAt(at, start, avail)).toBe(want));
});

describe('channelLabel', () => {
	it('puts the channel number first', () =>
		expect(channelLabel({ lcn: 7, name: 'Seven' })).toBe('7 Seven'));
	it('is just the name without one', () =>
		expect(channelLabel({ lcn: null, name: 'Seven' })).toBe('Seven'));
});
