import { describe, expect, it } from 'vitest';
import {
	DEFAULT_TEMPLATE,
	effectiveTemplate,
	SAMPLES,
	TOKENS,
	insertAt,
	previewSegments,
	renderTemplate,
	templateToSave,
	tokenText,
	unknownTokens
} from './naming.js';

describe('renderTemplate', () => {
	it.each([
		['{title} ({year})', { title: 'Inception', year: 2010 }, 'Inception (2010)'],
		['S{season:02}E{episode:02}', { season: 2, episode: 5 }, 'S02E05'],
		['{track:03}', { track: 7 }, '007'],
		['{title:02}', { title: 'X' }, '{title:02}'],
		['{missing}', {}, '{missing}'],
		['{open', { open: 1 }, '{open']
	])('%s', (t, data, want) => expect(renderTemplate(t, data)).toBe(want));
});

// Expected paths match the server tests in crates/db/src/media_root_naming.rs.
describe('previewSegments', () => {
	it.each([
		[
			DEFAULT_TEMPLATE.tv,
			{
				show_title: 'Breaking Bad',
				year: 2008,
				season: 2,
				episode: 5,
				episode_title: 'Breakage',
				ext: 'mkv'
			},
			['Breaking Bad (2008)', 'Season 02', 'Breaking Bad - S02E05 - Breakage.mkv']
		],
		[
			DEFAULT_TEMPLATE.tv,
			{ show_title: 'Lost', season: 1, episode: 3, ext: 'mkv' },
			['Lost', 'Season 01', 'Lost - S01E03.mkv']
		],
		[
			DEFAULT_TEMPLATE.movie,
			{ title: 'Alien: Covenant', year: 2017, ext: 'mp4' },
			['Alien - Covenant (2017)', 'Alien - Covenant (2017).mp4']
		],
		['{series}/{title}.{ext}', { title: 'Hail Mary', ext: 'epub' }, ['Hail Mary.epub']],
		['{title}.{ext}', { title: 'What?' }, ['What']]
	])('%s', (t, data, want) => expect(previewSegments(t, data)).toEqual(want));

	it('renders every default against its own samples with nothing left over', () => {
		for (const [type, tmpl] of Object.entries(DEFAULT_TEMPLATE)) {
			for (const s of SAMPLES[type as keyof typeof SAMPLES]) {
				expect(previewSegments(tmpl, s.data).join('/')).not.toMatch(/[{}]/);
			}
		}
	});
});

describe('tokens', () => {
	it('default templates only use tokens offered for their type', () => {
		for (const [type, tmpl] of Object.entries(DEFAULT_TEMPLATE)) {
			expect(unknownTokens(tmpl, type as keyof typeof TOKENS)).toEqual([]);
		}
	});
	it.each([
		['{title}/{show_title}/{bogus:02}', 'movie', ['show_title', 'bogus']],
		['{track_number}', 'audiobook', []]
	] as const)('%s', (t, type, want) => expect(unknownTokens(t, type)).toEqual(want));
	it.each([
		[{ name: 'title', label: '' }, '{title}'],
		[{ name: 'season', label: '', pad: 2 }, '{season:02}'],
		[{ name: 'track', label: '', pad: 3 }, '{track:03}']
	])('%o', (t, want) => expect(tokenText(t)).toBe(want));
});

describe('templateToSave', () => {
	it.each([
		['', 'movie', DEFAULT_TEMPLATE.movie],
		['   ', 'tv', DEFAULT_TEMPLATE.tv],
		[' {title}.{ext} ', 'movie', '{title}.{ext}']
	] as const)('%j', (t, type, want) => expect(templateToSave(t, type)).toBe(want));
});

describe('effectiveTemplate', () => {
	it.each([
		[null, 'book', DEFAULT_TEMPLATE.book],
		['', 'book', DEFAULT_TEMPLATE.book],
		['{title}.{ext}', 'book', '{title}.{ext}']
	] as const)('%j', (saved, type, want) => expect(effectiveTemplate(saved, type)).toBe(want));
});

describe('insertAt', () => {
	it.each([
		['ab', 1, 'X', 'aXb', 2],
		['ab', 99, 'X', 'abX', 3],
		['ab', -1, 'X', 'Xab', 1]
	])('%s @%i', (t, at, tok, want, caret) =>
		expect(insertAt(t, at, tok)).toEqual({ text: want, caret })
	);
});
