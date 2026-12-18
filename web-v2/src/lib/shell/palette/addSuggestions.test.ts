import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({ resolve: (id: string) => id }));

const { addSuggestions } = await import('./addSuggestions.js');
import type { SearchSuggestion } from '#lib/api/search.js';

const s = (
	title: string,
	media_type: SearchSuggestion['media_type'],
	source: SearchSuggestion['source'] = 'tmdb'
): SearchSuggestion => ({ title, media_type, source });

describe('addSuggestions', () => {
	it.each([
		[
			'drops what the library already has',
			[s('Dune', 'movie', 'library'), s('Dune: Part Two', 'movie')],
			[],
			['Dune: Part Two']
		],
		[
			'drops a title the palette already shows as a library result',
			[s('Dune', 'movie'), s('Dune Messiah', 'book', 'hardcover')],
			['dune'],
			['Dune Messiah']
		],
		[
			'drops channels, guide entries, authors and sports',
			[
				s('Dune Live', 'livetv', 'guide'),
				s('Frank Herbert', 'author', 'hardcover'),
				s('Dune FC', 'sports')
			],
			[],
			[]
		],
		[
			'keeps one row per title and kind',
			[s('Dune', 'movie'), s('dune', 'movie', 'tmdb_export'), s('Dune', 'tv')],
			[],
			['Dune', 'Dune']
		],
		[
			'stops at the limit',
			[s('A', 'movie'), s('B', 'tv'), s('C', 'book'), s('D', 'movie'), s('E', 'tv')],
			[],
			['A', 'B', 'C', 'D']
		]
	])('%s', (_, list, shown, titles) => {
		expect(addSuggestions(list, shown).map((r) => r.title)).toEqual(titles);
	});

	it('links each title to the add search for its kind', () => {
		expect(addSuggestions([s('Severance', 'tv')], [])).toEqual([
			{
				key: 'add:tv:severance',
				title: 'Severance',
				kind: 'TV series',
				href: '/search?q=Severance&add=1&kind=tv'
			}
		]);
	});
});
