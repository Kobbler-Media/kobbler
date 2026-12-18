import { describe, expect, it } from 'vitest';
import type { IdentifyResult } from '#lib/api/identify.js';
import {
	flipSource,
	manualCandidate,
	resultKey,
	selection,
	sourceList,
	toggle,
	type PickState
} from './pick.js';

function result(
	kind: IdentifyResult['kind'],
	title: string,
	year: number | null,
	sources: [string, string][],
	ids: Record<string, string> = {},
	extra: Partial<IdentifyResult> = {}
): IdentifyResult {
	return {
		kind,
		title,
		year,
		description: null,
		art: null,
		byline: null,
		narrator: null,
		duration_seconds: null,
		page_count: null,
		identifiers: { ...Object.fromEntries(sources.map(([p, id]) => [`${p}_id`, id])), ...ids },
		sources: sources.map(([provider, provider_id]) => ({
			provider,
			provider_id,
			title,
			year,
			description: null,
			art: `${provider}.jpg`
		})),
		related: false,
		library_id: null,
		...extra
	};
}

const sev = result(
	'tv',
	'Severance',
	2022,
	[
		['tmdb', '95396'],
		['omdb', 'tt1']
	],
	{ imdb_id: 'tt1' }
);
const sevTvdb = result('tv', 'Severance', 2022, [['tvdb', '371980']]);
const sevMovie = result('movie', 'Severance', 2006, [['tmdb', '9846']]);
const phm = result(
	'book',
	'Project Hail Mary',
	2021,
	[
		['hardcover', 'h1'],
		['openlibrary', 'o1']
	],
	{ isbn: '978' },
	{ authors: ['Andy Weir'] }
);
const phmAudio = result(
	'audiobook',
	'Project Hail Mary',
	2021,
	[['audnexus', 'B0']],
	{ asin: 'B0' },
	{ narrator: 'Ray Porter' }
);
const martian = result('book', 'The Martian', 2014, [['hardcover', 'h2']]);
const all = [sev, sevTvdb, sevMovie, phm, phmAudio, martian];

const state = (picks: IdentifyResult[], extra: Partial<PickState> = {}): PickState => ({
	picks: picks.map(resultKey),
	dropped: {},
	detailsFrom: null,
	...extra
});

describe('selection', () => {
	it('is empty with nothing picked', () => {
		expect(selection(all, state([]))).toBeNull();
	});

	it('links every source of every pick, first one supplying details', () => {
		const s = selection(all, state([sev, sevTvdb]))!;
		expect(s.sources.map((x) => x.provider)).toEqual(['tmdb', 'omdb', 'tvdb']);
		expect(s.identifiers).toEqual({
			tmdb_id: '95396',
			omdb_id: 'tt1',
			imdb_id: 'tt1',
			tvdb_id: '371980'
		});
		expect(s.primary.provider).toBe('tmdb');
		expect(s.clash).toBe(false);
	});

	it('takes details from the chosen source', () => {
		const s = selection(all, state([sev, sevTvdb], { detailsFrom: 'tvdb' }))!;
		expect(s.primary.provider_id).toBe('371980');
		expect(s.primary.art).toBe('tvdb.jpg');
	});

	it('drops an unticked source and its id', () => {
		const s0 = state([sev]);
		const s = selection(all, flipSource(s0, sev, 'omdb'))!;
		expect(s.sources.map((x) => x.provider)).toEqual(['tmdb']);
		expect(s.identifiers.omdb_id).toBeUndefined();
		expect(s.identifiers.imdb_id).toBe('tt1');
	});

	it.each([
		['show and movie', [sev, sevMovie], true],
		['same show twice', [sev, sevTvdb], false],
		['book and its recording', [phm, phmAudio], false],
		['two different books', [phm, martian], true]
	])('clash: %s', (_, picks, clash) => {
		expect(selection(all, state(picks))!.clash).toBe(clash);
	});

	it('knows a book and its recording', () => {
		const s = selection(all, state([phm, phmAudio]))!;
		expect(s.bookAndRecording).toBe(true);
		expect(s.identifiers).toMatchObject({
			isbn: '978',
			asin: 'B0',
			hardcover_id: 'h1',
			audnexus_id: 'B0'
		});
		expect(s.primary.authors).toEqual(['Andy Weir']);
	});

	it('reports a pick already in the library', () => {
		const owned = { ...sevMovie, library_id: 'lib-1' };
		expect(selection([owned], state([owned]))!.libraryId).toBe('lib-1');
	});
});

describe('pick state', () => {
	it('toggles a result in and out', () => {
		const s = toggle(state([]), resultKey(sev));
		expect(s.picks).toEqual([resultKey(sev)]);
		expect(toggle(s, resultKey(sev)).picks).toEqual([]);
	});

	it('keeps the last source of a result', () => {
		const s = flipSource(state([sevTvdb]), sevTvdb, 'tvdb');
		expect(s.dropped).toEqual({});
	});

	it('ignores source flips on results that are not picked', () => {
		const s = state([]);
		expect(flipSource(s, sev, 'omdb')).toBe(s);
	});
});

describe('sourceList', () => {
	it.each([
		[[], ''],
		[['TMDB'], 'TMDB'],
		[['TMDB', 'TVDB'], 'TMDB and TVDB'],
		[['TMDB', 'TVDB', 'IMDb'], 'TMDB, TVDB and IMDb']
	])('%j', (names, want) => expect(sourceList(names)).toBe(want));
});

describe('manualCandidate', () => {
	it('names the details source and carries the rest as identifiers', () => {
		const c = manualCandidate(selection(all, state([sev, sevTvdb], { detailsFrom: 'tvdb' }))!);
		expect(c).toEqual({
			provider: 'tvdb',
			provider_id: '371980',
			title: 'Severance',
			year: 2022,
			identifiers: { tmdb_id: '95396', omdb_id: 'tt1', imdb_id: 'tt1' },
			poster_url: 'tvdb.jpg'
		});
	});

	it('gives books a cover and authors', () => {
		const c = manualCandidate(selection(all, state([phm]))!);
		expect(c.cover_url).toBe('hardcover.jpg');
		expect(c.authors).toEqual(['Andy Weir']);
		expect(c.poster_url).toBeUndefined();
	});
});
