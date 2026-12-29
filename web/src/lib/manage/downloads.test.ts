import { describe, expect, it, vi } from 'vitest';
vi.mock('$app/paths', () => ({
	resolve: (id: string, p?: Record<string, string>) =>
		id.replace(/\[(\w+)\]/g, (_, k) => p?.[k] ?? '')
}));
const d = await import('./downloads.js');
import type { EnrichedDownload } from '#lib/api/wanted.js';

function dl(over: Partial<EnrichedDownload> = {}): EnrichedDownload {
	return {
		id: 'x',
		name: 'Release',
		protocol: 'torrent',
		status: 'downloading',
		progress: 40,
		last_poll_at: null,
		last_poll_error: null,
		created_at: '2026-12-17T10:00:00Z',
		updated_at: '2026-12-17T10:00:00Z',
		download_client_id: null,
		external_id: null,
		file_path: null,
		error: null,
		callback_sent_at: null,
		import_confirmed_at: null,
		files_json: null,
		release_payload: null,
		release_interpretation_json: null,
		metadata: {},
		callback_attempts: 0,
		callback_last_attempt_at: null,
		callback_error: null,
		files_scan_error: null,
		client_progress: null,
		download_client_name: null,
		api_key_id: null,
		api_key_name: null,
		media: null,
		...over
	};
}

describe('section', () => {
	it.each([
		['pending', null, 'active'],
		['searching', null, 'active'],
		['downloading', null, 'active'],
		['processing', null, 'active'],
		['completed', null, 'completed'],
		['imported', null, 'completed'],
		['needs_review', null, 'completed'],
		['completed', 'callback 500', 'failed'],
		['failed', null, 'failed'],
		['error', null, 'failed'],
		['cancelled', null, null]
	])('%s (callback %s) -> %s', (status, cb, out) => {
		expect(d.section(dl({ status, callback_error: cb }))).toBe(out);
	});
});

describe('split: tab counts and the retry-all count agree (fix #36)', () => {
	const list = [
		dl({ id: '1', status: 'failed' }),
		dl({ id: '2', status: 'error' }),
		dl({ id: '3', status: 'completed', callback_error: 'boom' }),
		dl({ id: '4', status: 'completed' }),
		dl({ id: '5', status: 'downloading' })
	];
	const s = d.split(list);
	it('failed tab lists every failure, import failures included', () => {
		expect(s.failed.map((x) => x.id)).toEqual(['1', '2', '3']);
	});
	it('each download lands in exactly one tab', () => {
		expect(s.active.length + s.completed.length + s.failed.length).toBe(list.length);
	});
	it('every failed row has an action', () => {
		expect(s.failed.every((x) => d.canRetry(x) || d.ingestFailed(x))).toBe(true);
	});
});

describe('rejectTarget', () => {
	it.each([
		[{ book_id: 'b' }, { type: 'book', id: 'b' }],
		[{ movie_id: 'm' }, { type: 'movie', id: 'm' }],
		[
			{ episode_id: 'e', show_id: 's' },
			{ type: 'tv_episode', id: 'e' }
		],
		[{ original_metadata: { season_id: 's2' } }, { type: 'tv_season', id: 's2' }],
		[{ show_id: 's' }, null],
		[null, null]
	])('%o -> %o', (metadata, out) => expect(d.rejectTarget(dl({ metadata }))).toEqual(out));
});

describe('mediaHref', () => {
	const media = {
		id: 'M',
		title: 't',
		cover_url: null,
		author: null,
		author_id: null,
		series: null,
		series_id: null,
		series_index: null,
		subtitle: null
	};
	it.each([
		[{ movie_id: 'x' }, '/movies/M'],
		[{ episode_id: 'x' }, '/tv/M'],
		[{ book_id: 'x' }, '/books/M']
	])('%o -> %s', (metadata, out) => expect(d.mediaHref(dl({ metadata, media }))).toBe(out));
	it('no media, no link', () => expect(d.mediaHref(dl())).toBeNull());
});

describe('progressLine', () => {
	const now = Date.parse('2026-12-17T12:00:00Z');
	it('shows done of total, speed and eta', () => {
		const x = dl({
			progress: 50,
			client_progress: {
				total_size: 2 * 1024 ** 3,
				download_rate: 5 * 1024 ** 2,
				eta_time: '2026-12-17T12:10:00Z'
			}
		});
		expect(d.progressLine(x, now)).toBe('1.0 GB of 2.0 GB · 5.0 MB/s · 10m left');
	});
	it('falls back to the release size', () => {
		expect(d.progressLine(dl({ progress: null, release_payload: { size: 1024 ** 2 } }), now)).toBe(
			'1.0 MB'
		);
	});
});

describe('applyEvent', () => {
	const media = {
		id: 'M',
		title: 't',
		cover_url: null,
		author: null,
		author_id: null,
		series: null,
		series_id: null,
		series_index: null,
		subtitle: null
	};
	const list = [dl({ id: 'a', media, progress: 10 })];
	it('update keeps enrichment', () => {
		const { media: _m, ...raw } = dl({ id: 'a', progress: 70 });
		const out = d.applyEvent(list, { kind: 'kobload_download_updated', download: raw });
		expect(out[0].progress).toBe(70);
		expect(out[0].media?.id).toBe('M');
	});
	it('created prepends', () => {
		const { media: _m, ...raw } = dl({ id: 'b' });
		expect(
			d.applyEvent(list, { kind: 'kobload_download_created', download: raw }).map((x) => x.id)
		).toEqual(['b', 'a']);
	});
	it('snapshot replaces the list but keeps known media', () => {
		const { media: _m, ...a } = dl({ id: 'a' });
		const { media: _n, ...c } = dl({ id: 'c' });
		const out = d.applyEvent(list, { kind: 'kobload_download_snapshot', downloads: [a, c] });
		expect(out.map((x) => [x.id, x.media?.id ?? null])).toEqual([
			['a', 'M'],
			['c', null]
		]);
	});
});

describe('statusPill', () => {
	it.each([
		[{ status: 'downloading', progress: 41.6 }, 'Downloading 42%'],
		[{ status: 'completed', callback_error: 'x' }, 'Import failed'],
		[{ status: 'needs_review' }, 'Waiting in ingest'],
		[{ status: 'error' }, 'Failed']
	])('%o -> %s', (o, label) => expect(d.statusPill(dl(o)).label).toBe(label));
});
