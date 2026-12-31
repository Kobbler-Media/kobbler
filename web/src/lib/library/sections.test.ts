import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/paths', () => ({ resolve: (id: string) => id }));
const { librarySections } = await import('./sections.js');
import { DEFAULT_MENU } from '#lib/shell/menu.js';
import type { LibraryStats } from '#lib/api/types.js';

const stats = { movies_count: 7, books_count: 1200, sports_count: 2, shelves_count: 0 };

describe('librarySections', () => {
	const rows = librarySections(
		new Proxy(stats, { get: (t, k) => t[k as keyof typeof t] ?? 1 }) as unknown as LibraryStats,
		DEFAULT_MENU
	);
	it.each([
		['/movies', '7'],
		['/books', '1,200'],
		['/shelves', '0']
	])('%s has %s', (href, note) => expect(rows.find((r) => r.href === href)?.note).toBe(note));

	it('lists everything before the counts arrive', () => {
		const early = librarySections(null, DEFAULT_MENU);
		expect(early.map((r) => r.href)).toEqual(rows.map((r) => r.href));
		expect(early[0].note).toBeNull();
	});

	it.each([
		['after TV shows, as the menu comes', DEFAULT_MENU, false, ['/movies', '/tv', '/livetv']],
		[
			'where this person put it',
			['livetv', 'movies', 'tv'].map((id) => ({ id, hidden: false })),
			true,
			['/livetv', '/movies', '/tv']
		],
		[
			'for IPTV alone',
			['movies', 'iptv', 'tv'].map((id) => ({ id, hidden: false })),
			true,
			['/movies', '/livetv', '/tv']
		]
	])('has live television %s', (_, menu, ordered, want) =>
		expect(
			librarySections(null, menu, ordered)
				.map((r) => r.href)
				.slice(0, 3)
		).toEqual(want)
	);

	it.each([
		['own order', ['books', 'tv', 'movies'], ['/books', '/tv', '/movies', '/people', '/authors']],
		['no reading', ['sports'], ['/sports']],
		[
			'audiobooks alone keep the shared lists',
			['audiobooks'],
			['/audiobooks', '/authors', '/series']
		]
	])('%s', (_, ids, want) => {
		const got = librarySections(
			null,
			ids.map((id) => ({ id, hidden: false }))
		).map((r) => r.href);
		expect(got.slice(0, want.length)).toEqual(want);
	});
});
