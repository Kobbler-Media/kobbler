import { describe, expect, it, vi } from 'vitest';
vi.mock('$app/paths', () => ({
	resolve: (id: string, p?: Record<string, string>) =>
		id.replace(/\[(\w+)\]/g, (_, k) => p?.[k] ?? '')
}));
const { entityHref, entityLabel } = await import('./entity.js');

describe('entityHref', () => {
	it.each([
		['book', 'b1', '/books/b1'],
		['movie', 'm1', '/movies/m1'],
		['tv_show', 's1', '/tv/s1'],
		['tv_episode', 'e1', '/tv/episodes/e1'],
		['tv_season', 'x', '/tv/seasons/x'],
		['author', 'a', '/authors/a'],
		['person', 'p', '/people/p'],
		['device', 'd', null],
		[null, 'x', null],
		['movie', null, null]
	])('%s %s -> %s', (t, id, out) => expect(entityHref(t, id)).toBe(out));
});

describe('entityLabel', () => {
	it.each([
		['tv_show', 'TV show'],
		['media_root', 'Library folder'],
		['shelf_item', 'Shelf item']
	])('%s -> %s', (t, out) => expect(entityLabel(t)).toBe(out));
});
