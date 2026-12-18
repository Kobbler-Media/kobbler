import { describe, expect, it } from 'vitest';
import type { IptvUnmatchedSource } from '#lib/api/types.js';
import { matchLabel, streamMeta } from './unmatched.js';

describe('matchLabel', () => {
	it.each([
		[null, null],
		[0.95, 'Close match'],
		[0.9, 'Close match'],
		[0.7, 'Likely match'],
		[0.3, 'Possible match']
	])('%s', (c, want) => expect(matchLabel(c)).toBe(want));
});

describe('streamMeta', () => {
	const s = {
		remote_category_name: 'UK | News',
		language: 'en',
		stream_type: 'live'
	} as IptvUnmatchedSource;
	it('reads as provider, group and language', () =>
		expect(streamMeta(s, 'Acme TV')).toBe('Acme TV · UK | News · EN'));
	it('names non-live streams', () =>
		expect(streamMeta({ ...s, stream_type: 'movie', language: null }, undefined)).toBe(
			'UK | News · movie'
		));
});
