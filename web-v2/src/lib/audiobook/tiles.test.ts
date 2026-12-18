import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/shell/link.js', () => ({
	route: (_: string, p: { id: string }) => `/audiobooks/${p.id}`
}));

const { bookTile, continueTile, inProgress, progressById } = await import('./tiles.js');
import type { Book, ReadNextItem } from '#lib/api/types.js';

const rn = (id: string, type: 'book' | 'audiobook', pct: number | null): ReadNextItem => ({
	media_type: type,
	media_id: id,
	title: 'T' + id,
	subtitle: '',
	image_url: null,
	link: '',
	progress_percent: pct,
	position_seconds: null,
	duration_seconds: null,
	updated_at: ''
});

describe('audiobook tiles', () => {
	it('keeps unfinished audiobooks only', () => {
		const list = [
			rn('a', 'audiobook', 26),
			rn('b', 'book', 10),
			rn('c', 'audiobook', 100),
			rn('d', 'audiobook', null)
		];
		expect(inProgress(list).map((r) => r.media_id)).toEqual(['a', 'd']);
		expect([...progressById(list)]).toEqual([
			['a', 26],
			['d', 0]
		]);
	});

	it.each([
		[{ authors: [{ id: null, name: 'Ann' }], duration_seconds: 5400 }, 'Ann · 1h 30m'],
		[{ authors: [], duration_seconds: null }, '']
	])('book meta %j -> %s', (extra, meta) => {
		const b = { id: 'x', title: 'X', cover_url: null, ...extra } as unknown as Book;
		expect(bookTile(b, new Map([['x', 40]]))).toEqual({
			id: 'x',
			href: '/audiobooks/x',
			title: 'X',
			meta,
			cover: null,
			progress: 40
		});
	});

	it('continue tiles fall back to the percent listened', () => {
		expect(continueTile(rn('a', 'audiobook', 26.4)).meta).toBe('26% listened');
	});
});
