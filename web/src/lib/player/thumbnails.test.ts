import { describe, expect, it } from 'vitest';
import { findThumbnailAtTime, parseVttThumbnails } from './thumbnails.js';

const VTT = `WEBVTT

00:00:00.000 --> 00:00:10.000
sprite_001.jpg#xywh=0,0,160,90

00:00:10.000 --> 00:00:20.000
sprite_001.jpg#xywh=160,0,160,90

00:00:20.000 --> 00:00:30.000
no-fragment.jpg
`;

describe('parseVttThumbnails', () => {
	const entries = parseVttThumbnails(VTT, '/api/s/1/thumbnails.vtt');

	it('resolves sprite files beside the VTT and skips cues without a region', () => {
		expect(entries).toEqual([
			{ start: 0, end: 10, url: '/api/s/1/thumbnails/sprite_001.jpg', x: 0, y: 0, w: 160, h: 90 },
			{ start: 10, end: 20, url: '/api/s/1/thumbnails/sprite_001.jpg', x: 160, y: 0, w: 160, h: 90 }
		]);
	});

	it.each([
		[0, 0],
		[9.99, 0],
		[10, 160],
		[25, null]
	])('at %s s picks the tile at x=%s', (t, x) => {
		expect(findThumbnailAtTime(entries, t)?.x ?? null).toBe(x);
	});
});
