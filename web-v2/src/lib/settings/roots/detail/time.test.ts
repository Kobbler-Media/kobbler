import { describe, expect, it } from 'vitest';
import { since } from './time.js';

const now = Date.parse('2026-12-17T12:00:00Z');

describe('since', () => {
	it.each([
		['2026-12-17T11:59:30Z', 'just now'],
		['2026-12-17T11:55:00Z', '5 minutes ago'],
		['2026-12-17T09:00:00Z', '3 hours ago'],
		['2026-12-16T12:00:00Z', 'yesterday'],
		['2026-11-01T12:00:00Z', 'last month'],
		['nope', 'at an unknown time']
	])('%s', (iso, want) => expect(since(iso, now)).toBe(want));
});
