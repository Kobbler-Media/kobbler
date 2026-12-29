import { describe, expect, it } from 'vitest';
import { hlsConfig, inBuffer, initialSeek, serverReason } from './hlsConfig.js';

describe('initialSeek', () => {
	it.each([
		[{}, 1300, 1300],
		[{}, 3, 0],
		[{ start_time: 1300 }, 1300, 0],
		[{ start_time: 0 }, 600, 600]
	])('%j from %s', (s, start, want) => {
		expect(initialSeek(s, start)).toBe(want);
	});
});

describe('inBuffer', () => {
	const ranges = (r: [number, number][]) => ({
		length: r.length,
		start: (i: number) => r[i][0],
		end: (i: number) => r[i][1]
	});
	it.each([
		[[[0, 10]], 5, true],
		[
			[
				[0, 10],
				[20, 30]
			],
			15,
			false
		],
		[
			[
				[0, 10],
				[20, 30]
			],
			25,
			true
		],
		[[], 0, false]
	] as [[number, number][], number, boolean][])('%j at %s', (r, t, want) => {
		expect(inBuffer(ranges(r), t)).toBe(want);
	});
});

describe('hlsConfig', () => {
	it('keeps a live holdback and none for VOD', () => {
		expect(hlsConfig(true).liveSyncDuration).toBe(20);
		expect(hlsConfig(false).liveSyncDuration).toBe(0);
	});
});

describe('serverReason', () => {
	const headers = (v: string | null) => ({
		get: (n: string) => (n.toLowerCase() === 'x-kobbler-error' ? v : null)
	});
	it.each([
		[
			'an XHR with the header',
			{ getResponseHeader: () => ' The stream is restarting. ' },
			'The stream is restarting.'
		],
		[
			'a fetch Response with the header',
			{ headers: headers('The stream is still getting ready.') },
			'The stream is still getting ready.'
		],
		['an XHR without it', { getResponseHeader: () => null }, null],
		['an empty header', { headers: headers('  ') }, null],
		['nothing at all', null, null]
	])('%s', (_name, details, want) => {
		expect(serverReason(details)).toBe(want);
	});
});
