import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({ resolve: (id: string) => id }));
const getTitleExtras = vi.hoisted(() => vi.fn());
vi.mock('#lib/api/discover.js', () => ({ getTitleExtras }));

const { extraRails, loadTitleExtras } = await import('./titleExtras.js');

const film = (id: string, year: number) => ({
	provider: 'tmdb',
	provider_id: id,
	media_type: 'movie' as const,
	title: `Film ${id}`,
	year,
	release_date: `${year}-05-01`,
	rating: 7
});
const none = { related: [], collection: null, trailer: null, scores: null };

describe('extraRails', () => {
	it('puts the series before what is only like it, with years', () => {
		const rails = extraRails({
			...none,
			related: [film('3', 2001)],
			collection: { name: 'Film Collection', items: [film('1', 1999), film('2', 2003)] }
		});
		expect(rails.map((r) => [r.title, r.tiles.map((t) => t.meta)])).toEqual([
			['Film Collection', ['1999', '2003']],
			['More like this', ['2001']]
		]);
	});
	it.each([
		['nothing found', none],
		['nothing loaded', null]
	])('has no rails with %s', (_, x) => expect(extraRails(x)).toEqual([]));
});

describe('loadTitleExtras', () => {
	it('asks nothing for a title TMDB does not know', async () => {
		expect(await loadTitleExtras('tv', null)).toBeNull();
		expect(getTitleExtras).not.toHaveBeenCalled();
	});
	it('leaves the page alone when it fails', async () => {
		getTitleExtras.mockRejectedValue(new Error('TMDB is down'));
		expect(await loadTitleExtras('movie', '5')).toBeNull();
		expect(getTitleExtras).toHaveBeenCalledWith('movie', '5');
	});
});
