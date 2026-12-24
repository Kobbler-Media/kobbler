import { describe, expect, it } from 'vitest';
import type { StreamOption } from '#lib/api/stream.js';
import { describeStream, groupStreams } from './describe.js';
import { optionKey } from './walk.js';

const option = (id: string, extra: Partial<StreamOption> = {}): StreamOption => ({
	id,
	release_title: `Show.S01E02.${id}`,
	size: 9_800_000_000,
	indexer: 'TPB',
	release_key: id,
	total_score: 1,
	match_score: 1,
	quality_score: 1,
	debrid_provider: 'Real-Debrid',
	debrid_provider_id: 'rd',
	cached: true,
	source_type: 'torrent',
	files: [],
	...extra
});

describe('describeStream', () => {
	it('says what the release is, in the order people compare them', () => {
		const row = describeStream(
			option('a', {
				quality: { resolution: '2160p', hdr: 'DV', codec: 'HEVC', audio: 'TrueHD' },
				audio_languages: ['en', 'spa']
			}),
			null
		);
		expect(row).toMatchObject({ quality: '2160p', facts: 'DV, HEVC, TrueHD · EN SPA', file: null });
	});

	it('names the file played out of a pack, and its size', () => {
		const row = describeStream(
			option('a', { files: [{ id: 3, path: 'Season 1/Show.S01E02.mkv', size: 1_100_000_000 }] }),
			null
		);
		expect(row.file).toBe('Show.S01E02.mkv');
		expect(row.size).toBe(describeStream(option('b', { size: 1_100_000_000 }), null).size);
	});

	it.each(['Show.S01E02.a', 'Show.S01E02.H.264'])(
		'does not repeat %s, which is one file',
		(name) => {
			const files = [{ id: 1, path: `${name}.mkv`, size: 1 }];
			expect(describeStream(option('a', { release_title: name, files }), null).file).toBeNull();
		}
	);

	it.each([
		['plays', {}, true, 'playing'],
		['is held', { availability: 'ready' }, false, 'ready'],
		['must be downloaded', { availability: 'uncached' }, false, 'waiting'],
		['is not held, from an older server', { cached: false }, false, 'waiting'],
		['failed before', { playback: 'failed' }, false, 'failed'],
		['was marked bad', { reported_bad: true }, false, 'failed']
	] as const)('a stream that %s', (_n, extra, playing, want) => {
		const o = option('a', extra as Partial<StreamOption>);
		expect(describeStream(o, playing ? optionKey(o) : null).state).toBe(want);
	});
});

it('keeps the server groups and leaves empty ones out', () => {
	const groups = groupStreams(
		[option('a', { group: 'failed' }), option('b', { group: 'played' }), option('c')],
		null
	);
	expect(groups.map((g) => [g.label, g.rows.map((r) => r.option.id)])).toEqual([
		['Played before', ['b']],
		['Available', ['c']],
		['Previously failed', ['a']]
	]);
});
