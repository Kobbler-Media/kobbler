import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({ resolve: (id: string) => id }));
const { librarySections } = await import('./sections.js');
import type { LibraryStats } from '#lib/api/types.js';

const stats = { movies_count: 7, books_count: 1200, sports_count: 2, shelves_count: 0 };

describe('librarySections', () => {
	const rows = librarySections(
		new Proxy(stats, { get: (t, k) => t[k as keyof typeof t] ?? 1 }) as unknown as LibraryStats,
		false
	);
	it.each([
		['/movies', '7'],
		['/books', '1,200'],
		['/shelves', '0']
	])('%s has %s', (href, note) => expect(rows.find((r) => r.href === href)?.note).toBe(note));

	it('lists everything before the counts arrive', () => {
		const early = librarySections(null, false);
		expect(early.map((r) => r.href)).toEqual(rows.map((r) => r.href));
		expect(early[0].note).toBeNull();
	});

	it('leaves Sports off a kids profile, where it only answers 403', () => {
		expect(librarySections(null, true).map((r) => r.href)).not.toContain('/sports');
	});
});
