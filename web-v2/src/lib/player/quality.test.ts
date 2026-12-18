import { describe, expect, it } from 'vitest';
import { qualityChip, resolutionLabel } from './quality.js';

describe('quality chip', () => {
	it.each([
		[2160, '4K'],
		[1080, '1080p'],
		[800, '720p'],
		[360, '360p'],
		[0, null]
	])('%s', (h, want) => {
		expect(resolutionLabel(h)).toBe(want);
	});

	it.each([
		['direct_play', 1080, false, '1080p · Direct'],
		['video_transcode', 720, false, '720p · Transcoding'],
		['remux', 0, true, 'Live']
	] as const)('%s %s', (method, h, live, label) => {
		expect(qualityChip(method, h, live).label).toBe(label);
	});
});
