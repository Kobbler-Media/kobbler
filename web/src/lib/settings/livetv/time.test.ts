import { describe, expect, it } from 'vitest';
import { since, until } from './time.js';

const now = Date.parse('2026-12-17T12:00:00Z');
const at = (msAgo: number) => new Date(now - msAgo).toISOString();

describe('since', () => {
	it.each([
		[10_000, 'just now'],
		[60_000, '1 minute ago'],
		[5 * 60_000, '5 minutes ago'],
		[3_600_000, '1 hour ago'],
		[3 * 3_600_000, '3 hours ago'],
		[2 * 86_400_000, '2 days ago']
	])('%d ms ago', (ago, want) => {
		expect(since(at(ago), now)).toBe(want);
	});

	it('falls back to a date after a month', () => {
		expect(since(at(40 * 86_400_000), now)).toMatch(/^on /);
	});
});

describe('until', () => {
	it.each([
		[-1000, 'shortly'],
		[30_000, 'shortly'],
		[10 * 60_000, 'in 10 minutes'],
		[2 * 3_600_000, 'in 2 hours'],
		[3 * 86_400_000, 'in 3 days']
	])('%d ms ahead', (ahead, want) => {
		expect(until(new Date(now + ahead).toISOString(), now)).toBe(want);
	});
});
