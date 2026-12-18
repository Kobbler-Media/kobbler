import { describe, expect, it } from 'vitest';
import { filterServices, sameSelection, servicesToSave, watchError } from './services.js';

const p = (provider_id: number, provider_name: string) => ({ provider_id, provider_name });
const list = [p(8, 'Netflix'), p(9, 'Amazon Prime Video'), p(337, 'Disney Plus')];

describe('filterServices', () => {
	it.each([
		['', 3],
		['  ', 3],
		['net', 1],
		['PLUS', 1],
		['zzz', 0]
	])('%j', (q, n) => expect(filterServices(list, q)).toHaveLength(n));
});

describe('servicesToSave', () => {
	it.each([
		[
			'picks from the list',
			[],
			[8, 337],
			[
				{ id: 8, name: 'Netflix' },
				{ id: 337, name: 'Disney Plus' }
			]
		],
		[
			'keeps a saved one missing from this region',
			[{ id: 15, name: 'Hulu' }],
			[8, 15],
			[
				{ id: 8, name: 'Netflix' },
				{ id: 15, name: 'Hulu' }
			]
		],
		[
			'drops a saved one that was unticked',
			[{ id: 15, name: 'Hulu' }],
			[8],
			[{ id: 8, name: 'Netflix' }]
		],
		['empty', [{ id: 8, name: 'Netflix' }], [], []]
	])('%s', (_, saved, sel, want) => {
		expect(servicesToSave(list, saved, new Set(sel))).toEqual(want);
	});
});

describe('watchError', () => {
	it.each([
		[
			'TMDB error: Provider error: TMDB API key not configured',
			'Needs TMDB. Turn on TMDB and add its API key under Metadata providers.'
		],
		['TMDB not enabled', 'Needs TMDB. Turn on TMDB and add its API key under Metadata providers.'],
		['TMDB error: timeout', 'The list of services could not be loaded from TMDB.']
	])('%s', (raw, want) => expect(watchError(raw)).toBe(want));
});

describe('sameSelection', () => {
	it.each([
		[[], [], true],
		[[{ id: 8, name: 'N' }], [8], true],
		[[{ id: 8, name: 'N' }], [9], false],
		[[{ id: 8, name: 'N' }], [8, 9], false]
	])('%j %j', (saved, sel, want) => expect(sameSelection(saved, new Set(sel))).toBe(want));
});
