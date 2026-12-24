import { expect, it } from 'vitest';
import { streamQuality } from './streamQuality.js';

it.each([
	['hd', 'HD'],
	['FHD', 'FHD'],
	['4k', '4K'],
	['720P', '720p'],
	['unknown', ''],
	[null, '']
])('%s reads as "%s"', (raw, want) => {
	expect(streamQuality(raw)).toBe(want);
});
