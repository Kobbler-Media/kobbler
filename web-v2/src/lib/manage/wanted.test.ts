import { describe, expect, it, vi } from 'vitest';
vi.mock('$app/paths', () => ({
	resolve: (id: string, p?: Record<string, string>) =>
		id.replace(/\[(\w+)\]/g, (_, k) => p?.[k] ?? '')
}));
const w = await import('./wanted.js');
import type { WantedEntry } from '#lib/api/wanted.js';
import type { EnrichedDownload } from '#lib/api/wanted.js';

const base = {
	art_url: null,
	has_file: false,
	updated_at: '2026-12-08T00:00:00Z',
	want_status: 'wanted'
};
const movie: WantedEntry = {
	...base,
	kind: 'movie',
	id: 'm1',
	title: 'Dune: Part Two',
	year: 2024
};
const upgrade: WantedEntry = {
	...base,
	kind: 'movie',
	id: 'm2',
	title: 'The Holdovers',
	has_file: true,
	want_status: 'searching'
};
const book: WantedEntry = {
	...base,
	kind: 'book',
	id: 'b1',
	title: 'Piranesi',
	author: 'Susanna Clarke',
	updated_at: '2026-12-09T00:00:00Z'
};
const season: WantedEntry = {
	...base,
	kind: 'tv_season',
	id: 's6',
	title: 'Brooklyn Nine-Nine',
	show_id: 'show',
	season_identifier: '6',
	is_special: false,
	episodes: 16,
	season_episodes: 18,
	want_status: 'downloading'
};

function dl(
	meta: Record<string, string>,
	progress: number,
	size: number,
	status = 'downloading'
): EnrichedDownload {
	return {
		id: Math.random().toString(),
		status,
		progress,
		metadata: meta,
		client_progress: { total_size: size },
		media: null
	} as unknown as EnrichedDownload;
}

describe('toRow', () => {
	it.each([
		[movie, 'Movie · 2024', 'notfound', '/movies/m1'],
		[upgrade, 'Movie', 'upgrade', '/movies/m2'],
		[book, 'Book · Susanna Clarke', 'notfound', '/books/b1'],
		[season, 'Season 6 · 16 of 18 episodes', 'downloading', '/tv/seasons/s6']
	] as const)('%#', (e, sub, state, href) => {
		const r = w.toRow(e);
		expect([r.sub, r.state, r.href]).toEqual([sub, state, href]);
	});
	it('says every episode when the whole season is wanted', () => {
		expect(w.toRow({ ...season, episodes: 18 }).sub).toBe('Season 6 · 18 episodes');
		expect(w.toRow({ ...season, is_special: true, episodes: 1, season_episodes: 1 }).sub).toBe(
			'Specials · 1 episode'
		);
	});
});

describe('withDownloads', () => {
	it('adds up every running download for a row and marks it downloading', () => {
		const rows = [movie, season, book].map(w.toRow);
		const list = [
			dl({ movie_id: 'm1' }, 50, 4e9),
			dl({ season_id: 's6', episode_id: 'e1' }, 100, 1e9),
			dl({ original_metadata: { season_id: 's6' } } as never, 0, 1e9),
			dl({ book_id: 'b1' }, 100, 1e6, 'completed')
		];
		const [m, s, b] = w.withDownloads(rows, list);
		expect([m.state, m.download?.pct, m.download?.fetched]).toEqual(['downloading', 50, 2e9]);
		expect([s.download?.pct, s.download?.fetched, s.download?.size]).toEqual([50, 1e9, 2e9]);
		expect([b.state, b.download]).toEqual(['notfound', null]);
	});
});

describe('statusLabel', () => {
	it.each([
		[{ ...movie, want_status: 'wanted' }, 'Not found yet'],
		[{ ...movie, want_status: 'searching' }, 'Searching now'],
		[{ ...movie, want_status: 'search_failed' }, 'Nothing found yet'],
		[{ ...movie, want_status: 'ingesting' }, 'Importing'],
		[upgrade, 'Looking for better quality'],
		[season, 'Downloading']
	] as const)('%#', (e, label) => expect(w.statusLabel(w.toRow(e))).toBe(label));
	it('shows the percentage while downloading', () => {
		const [r] = w.withDownloads([w.toRow(movie)], [dl({ movie_id: 'm1' }, 48.4, 1e9)]);
		expect(w.statusLabel(r)).toBe('Downloading 48%');
	});
});

describe('filterRows and counts', () => {
	const rows = [movie, upgrade, book, season].map(w.toRow);
	it.each([
		['all', 'all', '', ['b1', 'm1', 'm2', 's6']],
		['movie', 'all', '', ['m1', 'm2']],
		['show', 'all', '', ['s6']],
		['all', 'notfound', '', ['b1', 'm1']],
		['all', 'upgrade', '', ['m2']],
		['all', 'all', 'clarke', ['b1']]
	] as const)('%s %s %s', (kind, state, q, ids) => {
		expect(
			w
				.filterRows(rows, kind, state, q)
				.map((r) => r.id)
				.sort()
		).toEqual(ids);
	});
	it('counts states within the kind', () => {
		expect(w.stateCounts(rows, 'movie', '')).toEqual({
			all: 2,
			notfound: 1,
			downloading: 0,
			upgrade: 1
		});
		expect(w.kindCounts(rows)).toEqual({ all: 4, movie: 2, show: 1, book: 1 });
	});
});

describe('breakdown', () => {
	it.each([
		[[movie, movie, book], '2 movies, 1 book · none downloading'],
		[[season], '1 season · 1 download running'],
		[[season, { ...season, id: 'x' }], '2 seasons · 2 downloads running']
	] as const)('%#', (es, text) => expect(w.breakdown(es.map(w.toRow))).toBe(text));
});

describe('banner', () => {
	it.each([
		[
			1,
			3,
			'movie',
			'notfound',
			false,
			'1 selected. There are 3 not found movies in this view.',
			'Select all 3 not found'
		],
		[3, 3, 'movie', 'notfound', true, 'All 3 not found movies are selected.', 'Clear selection'],
		[0, 2, 'all', 'all', false, '0 selected. There are 2 items in this view.', 'Select all 2'],
		[1, 1, 'book', 'downloading', true, 'The 1 downloading book is selected.', 'Clear selection']
	] as const)('%#', (picked, shown, kind, state, all, text, action) => {
		expect(w.banner(picked, shown, kind, state, all)).toEqual({ text, action });
	});
});

describe('cancelSummary', () => {
	it('counts running downloads and what they fetched', () => {
		const rows = w.withDownloads([movie, book].map(w.toRow), [dl({ movie_id: 'm1' }, 50, 4e9)]);
		expect(w.cancelSummary(rows)).toEqual({ count: 1, fetched: 2e9 });
	});
});

describe('bulkToast', () => {
	const res = (done: number, skipped: number, failed: number, error?: string) => ({
		done,
		skipped,
		failed,
		results: failed ? [{ kind: 'movie' as const, id: 'x', outcome: 'failed' as const, error }] : []
	});
	it.each([
		[
			'search',
			res(3, 0, 0),
			'Searching for 3 items now. Results land here as they come in.',
			false
		],
		['unwant', res(1, 0, 0), 'Stopped looking for 1 item.', false],
		['cancel', res(2, 1, 0), 'Cancelled 2 downloads. 1 had nothing downloading.', false],
		[
			'search',
			res(1, 0, 2, 'Kobload not configured'),
			'Searching for 1 item now. Results land here as they come in. 2 did not work: Kobload not configured',
			false
		],
		['unwant', res(0, 0, 1, 'boom'), 'Could not stop looking for 1 item: boom', true]
	] as const)('%s %#', (action, r, message, bad) => {
		expect(w.bulkToast(action, r)).toEqual({ message, bad });
	});
});
