import { describe, expect, it } from 'vitest';
import { copyLine, fileQuality } from './copy.js';

describe('fileQuality', () => {
	it.each([
		[null, undefined],
		['1080p', '1080p'],
		[{ codec: 'h264', resolution: '1080p' }, '1080p h264'],
		[{}, undefined],
		[42, undefined]
	])('%o', (q, want) => expect(fileQuality(q)).toBe(want));
});

describe('copyLine', () => {
	const GB = 1024 * 1024 * 1024;
	it.each([
		[
			'release, quality and size',
			{
				release_title: 'Blah.S01E02.720p.CAKES',
				file_path: '/tv/Blah/S01E02.mkv',
				quality: '720p',
				file_size: 1.2 * GB
			},
			'Blah.S01E02.720p.CAKES · 720p · 1.2 GB'
		],
		[
			'quality as the API object',
			{
				release_title: 'Blah.S01E02.480p.HDTV.Junk',
				quality: { resolution: '480p', source: 'HDTV' },
				file_size: 350 * 1024 * 1024
			},
			'Blah.S01E02.480p.HDTV.Junk · 480p HDTV · 350 MB'
		],
		[
			'no release falls back to the file name',
			{
				release_title: null,
				file_path: '/tv/Blah/Season 01/Blah - S01E02.mkv',
				quality: null,
				file_size: 2 * GB
			},
			'Blah - S01E02.mkv · 2.0 GB'
		],
		[
			'episode summary shape',
			{ release_title: null, file_name: 'Blah - S01E02.mkv', quality: '1080p', file_size: null },
			'Blah - S01E02.mkv · 1080p'
		],
		['Windows path', { file_path: 'D:\\Media\\Blah.mkv' }, 'Blah.mkv'],
		['blank release falls back', { release_title: '  ', file_name: 'x.mkv' }, 'x.mkv']
	])('%s', (_, f, want) => expect(copyLine(f)).toBe(want));
});
