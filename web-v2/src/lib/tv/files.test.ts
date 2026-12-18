import { describe, expect, it } from 'vitest';
import { fileSummary, releaseQuery } from './files.js';

describe('fileSummary', () => {
	it('joins what is known', () => {
		expect(
			fileSummary({
				quality: { resolution: '720p' } as never,
				format: 'mkv',
				file_size: 1024 * 1024 * 1024 * 1.5,
				available: false
			})
		).toBe('720p · MKV · 1.5 GB · missing on disk');
	});
});

describe('releaseQuery', () => {
	it.each([
		['Scrubs', '1', '5', 'Scrubs S01E05'],
		['Scrubs', '12', '105', 'Scrubs S12E105'],
		[null, '2', '3', 'S02E03'],
		['News', '2024', '2024-01-02', 'News S2024E2024-01-02']
	])('%s %s %s', (t, s, e, want) => expect(releaseQuery(t, s, e)).toBe(want));
});
