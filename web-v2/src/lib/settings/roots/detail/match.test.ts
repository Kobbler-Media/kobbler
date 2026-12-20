import { describe, expect, it } from 'vitest';
import { bulkMessage, bulkOutcome, pickFromCandidate, pickItem, providerLabel } from './match.js';

describe('picks', () => {
	it('maps a stored candidate', () => {
		const p = pickFromCandidate(
			{
				provider: 'tmdb',
				provider_id: '27205',
				title: 'Inception',
				year: 2010,
				poster_url: 'p',
				confidence: 0.9
			},
			0
		);
		expect(p).toMatchObject({
			provider_id: '27205',
			year: 2010,
			art: 'p',
			sub: '2010 · TMDB',
			confidence: 0.9
		});
	});

	it('shows matcher confidence as a badge', () => {
		expect(
			pickItem(
				pickFromCandidate(
					{ provider: 'tmdb', provider_id: '1', title: 'A', year: null, confidence: 0.876 },
					0
				)
			).badge
		).toBe('88% sure');
	});
});

describe('labels', () => {
	it.each([
		['tmdb', 'TMDB'],
		['OpenLibrary', 'Open Library'],
		['other', 'other']
	])('%s', (p, want) => expect(providerLabel(p)).toBe(want));
});

describe('bulk outcome', () => {
	it.each([
		[null, 'Nothing changed.'],
		[{ resolved: 3 }, 'Added 3 files to the library.'],
		[{ reviewed: 1 }, '1 file ready to add.'],
		[
			{ resolved: 1, reviewed: 2, failed: 1 },
			'Added 1 file to the library, 2 files ready to add, 1 file failed.'
		],
		[{ failed: 2 }, 'Could not match 2 files.']
	])('%o', (r, want) => expect(bulkMessage(bulkOutcome(r))).toBe(want));
});
