import { describe, expect, it } from 'vitest';
import { accountSummary, addonUrl, keyMeta } from './stremio.js';

const NOW = Date.parse('2026-12-17T12:00:00Z');

describe('addonUrl', () => {
	it.each([
		['http://localhost:5196', 'abc-123', 'http://localhost:5196/stremio/abc-123/manifest.json'],
		['https://kob.example.com', 'a b', 'https://kob.example.com/stremio/a%20b/manifest.json']
	])('%s + %s', (origin, key, want) => expect(addonUrl(origin, key)).toBe(want));
});

describe('accountSummary', () => {
	it.each([
		[{ item_count: 0, last_synced_at: null }, '0 titles, not synced yet'],
		[{ item_count: 1, last_synced_at: '2026-12-17T11:55:00Z' }, '1 title, synced 5m ago'],
		[{ item_count: 42, last_synced_at: '2026-12-17T09:00:00Z' }, '42 titles, synced 3h ago']
	])('%o', (a, want) =>
		expect(accountSummary({ email: 'x@y', last_error: null, ...a }, NOW)).toBe(want)
	);
});

describe('keyMeta', () => {
	it.each([
		['2026-12-15T12:00:00Z', 'Created 2d ago'],
		['not a date', '']
	])('%s', (iso, want) => expect(keyMeta(iso, NOW)).toBe(want));
});
