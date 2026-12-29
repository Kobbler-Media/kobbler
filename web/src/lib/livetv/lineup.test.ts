import { describe, expect, it } from 'vitest';
import { lineupQuery, readFilters } from './lineup.js';

describe('lineup filters', () => {
	it.each([
		['', { limit: 500 }],
		['q=abc&network=ABC', { limit: 500, search: 'abc', network: 'ABC' }],
		['status=enabled', { limit: 500, enabled: true }],
		['status=hidden', { limit: 500, enabled: false }],
		['status=favourite', { limit: 500, favourite: true }],
		['status=bogus&guide=no&kind=radio', { limit: 500, has_guide: false, kind: 'radio' }],
		['guide=yes', { limit: 500, has_guide: true }]
	])('%j', (qs, want) => {
		const q = lineupQuery(readFilters(new URLSearchParams(qs)));
		expect(Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined))).toEqual(want);
	});
});
