import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ getTitleSuggestions: vi.fn() }));
vi.mock('#lib/api/index.js', () => api);
const { suggestTitles } = await import('./suggest.js');

const s = (title: string, media_type = 'movie') => ({ title, media_type, source: 'tmdb' });

describe('suggestTitles', () => {
	beforeEach(() => {
		api.getTitleSuggestions.mockReset();
	});

	it.each([
		['asks for the kinds being looked for', [s('Dune')], [['Dune', 'Movie']]],
		['drops what is already typed', [s('DUN'), s('Dunkirk')], [['Dunkirk', 'Movie']]],
		[
			'names both kinds when a title is two things',
			[s('Dune'), s('Dune', 'book'), s('Dune', 'movie')],
			[['Dune', 'Movie · Book']]
		],
		[
			'stops at four',
			['a', 'b', 'c', 'd', 'e'].map((t) => s(t)),
			['a', 'b', 'c', 'd'].map((t) => [t, 'Movie'])
		]
	])('%s', async (_, found, want) => {
		api.getTitleSuggestions.mockResolvedValue(found);
		const got = await suggestTitles('dun', ['movie', 'book']);
		expect(got.map((g) => [g.title, g.kind])).toEqual(want);
		expect(api.getTitleSuggestions).toHaveBeenCalledWith('dun', ['movie', 'book'], 5);
	});

	it('does without when the server has none to give', async () => {
		api.getTitleSuggestions.mockRejectedValue(new Error('down'));
		expect(await suggestTitles('dun', ['movie'])).toEqual([]);
	});
});
