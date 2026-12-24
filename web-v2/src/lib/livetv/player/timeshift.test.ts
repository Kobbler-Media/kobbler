import { describe, expect, it } from 'vitest';
import type { LivetvChannel } from '#lib/api/types.js';
import { behindLabel, clampSeek, neighbour } from './timeshift.js';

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
