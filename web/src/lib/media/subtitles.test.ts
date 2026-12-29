import { describe, expect, it } from 'vitest';
import type { SubtitleSearchResult } from '#lib/api/types.js';
import { languageName, rankSubtitles, subtitleMeta } from './subtitles.js';

const sub = (over: Partial<SubtitleSearchResult>): SubtitleSearchResult => ({
	provider: 'opensubtitles',
	id: '1',
	language: 'en',
	format: 'srt',
	is_forced: false,
	is_hearing_impaired: false,
	rating: null,
	download_count: null,
	...over
});

describe('languageName', () => {
	it.each([
		['en', 'English'],
		['pt-BR', 'Brazilian Portuguese'],
		['not a code', 'not a code']
	])('%s', (code, want) => expect(languageName(code)).toBe(want));
});

describe('rankSubtitles', () => {
	const results = [
		sub({ id: 'fr-few', language: 'fr', download_count: 5 }),
		sub({ id: 'en-none' }),
		sub({ id: 'en-many', download_count: 900 }),
		sub({ id: 'fr-many', language: 'fr', download_count: 1000 }),
		sub({ id: 'br', language: 'pt-BR', download_count: 7 })
	];
	it.each([
		[
			['en', 'fr', 'pt'],
			['en-many', 'en-none', 'fr-many', 'fr-few', 'br']
		],
		[
			['fr', 'en'],
			['fr-many', 'fr-few', 'en-many', 'en-none', 'br']
		],
		[['eng'], ['fr-many', 'en-many', 'br', 'fr-few', 'en-none']]
	])('asked for %j', (asked, want) =>
		expect(rankSubtitles(results, asked).map((r) => r.id)).toEqual(want)
	);
});

describe('subtitleMeta', () => {
	it.each([
		[{}, 'SRT · opensubtitles'],
		[{ rating: 8.46, download_count: 12345 }, 'SRT · opensubtitles · rated 8.5 · 12,345 downloads'],
		[{ download_count: 1 }, 'SRT · opensubtitles · 1 download'],
		[
			{ is_forced: true, is_hearing_impaired: true, rating: 0, download_count: 0 },
			'SRT · opensubtitles · forced · SDH'
		]
	])('%j', (over, want) => expect(subtitleMeta(sub(over))).toBe(want));
});
