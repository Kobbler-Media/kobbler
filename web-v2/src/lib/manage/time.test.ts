import { describe, expect, it } from 'vitest';
import { ago, until } from './time.js';

const now = Date.parse('2026-12-17T12:00:00Z');

describe('ago', () => {
	it.each([
		[null, ''],
		['nope', ''],
		['2026-12-17T11:59:40Z', 'just now'],
		['2026-12-17T11:55:00Z', '5m ago'],
		['2026-12-17T09:00:00Z', '3h ago'],
		['2026-12-15T12:00:00Z', '2d ago'],
		['2026-11-01T12:00:00Z', '1 Nov 2026']
	])('%s -> %s', (iso, out) => expect(ago(iso, now)).toBe(out));
});

describe('until', () => {
	it.each([
		[null, null],
		['2026-12-17T11:00:00Z', null],
		['2026-12-17T12:00:45Z', '45s'],
		['2026-12-17T12:12:00Z', '12m'],
		['2026-12-17T14:05:00Z', '2h 5m']
	])('%s -> %s', (iso, out) => expect(until(iso, now)).toBe(out));
});
