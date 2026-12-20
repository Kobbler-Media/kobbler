import { expect, it } from 'vitest';
import type { FileProbe } from '#lib/api/media-roots.js';
import { clock, detailFacts } from './facts.js';
import type { SortRow } from './inbox.js';

it.each([
	[59, '0:59'],
	[1324, '22:04'],
	[7265, '2:01:05']
])('clock(%i)', (s, want) => expect(clock(s)).toBe(want));

it('leaves out what is not known', () => {
	const row = {
		item: { file_size: 2048, created_at: '2026-12-20T10:00:00Z' },
		guess: { resolution: '720p' }
	} as SortRow;
	expect(detailFacts(row, null).map(([k]) => k)).toEqual(['Size', 'Picture', 'Found']);
	const probe = { width: 1920, height: 1080, duration_seconds: 60 } as FileProbe;
	expect(detailFacts(row, probe)).toContainEqual(['Picture', '1920 × 1080']);
});
