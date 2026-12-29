import { describe, expect, it } from 'vitest';
import type { Tile } from '#lib/media/tile.js';
import { inView, pickTile } from './settle.js';

describe('inView', () => {
	const row = [
		{ start: -90, end: 10 },
		{ start: 20, end: 120 },
		{ start: 130, end: 230 },
		{ start: 240, end: 340 }
	];
	it.each([
		['the ones wholly on screen', 0, 300, [1, 2]],
		['the ones partly on screen when none fits', 0, 80, [0, 1]],
		['nothing off screen', 400, 500, []]
	])('%s', (_, from, to, want) => expect(inView(row, from, to)).toEqual(want));
});

describe('pickTile', () => {
	const tile = (key: string, art: Partial<Tile>): Tile => ({ key, href: '/', title: key, ...art });
	const bare = tile('bare', {});
	const poster = tile('poster', { poster: 'p' });
	const first = tile('first', { poster: 'p', backdrop: 'b1' });
	const second = tile('second', { backdrop: 'b2' });
	it.each([
		[
			'a backdrop beats a poster, then the order of the row',
			[bare, poster, first, second],
			undefined,
			'first'
		],
		['what is showing is passed over', [first, second], 'first', 'second'],
		['a row of only what is showing keeps it', [first], 'first', 'first'],
		['posters stand in when nothing has a backdrop', [bare, poster], undefined, 'poster'],
		['nothing with art picks nothing', [bare], undefined, undefined]
	])('%s', (_, tiles, current, want) => expect(pickTile(tiles, current)?.key).toBe(want));
});
