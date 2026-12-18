import { describe, expect, it } from 'vitest';
import { friendlyKobloadError, kobloadTestLine } from './kobload.js';

describe('kobloadTestLine', () => {
	it('passes', () =>
		expect(kobloadTestLine({ success: true, message: 'Connection successful' })).toBe(
			'Connected to Kobload.'
		));
	it('throws the friendly message', () =>
		expect(() =>
			kobloadTestLine({ success: false, message: 'Kobload Base URL is not configured' })
		).toThrow('Save a Kobload address first.'));
});

describe('friendlyKobloadError', () => {
	it.each([
		['Kobload API Key is not configured', 'Save a Kobload API key first.'],
		[
			'Connection failed: HTTP 401 Unauthorized',
			'Kobload rejected the API key. Create a new one in Kobload under Settings, API keys.'
		],
		[
			'Connection failed: error sending request: connection refused',
			'Cannot reach Kobload. Check the address and that Kobload is running.'
		],
		[
			'Connection failed: 502 Bad Gateway',
			'Cannot reach Kobload. Check the address and that Kobload is running.'
		],
		['Connection failed: something odd', 'Connection failed: something odd']
	])('%s', (msg, want) => expect(friendlyKobloadError(msg)).toBe(want));
});
