import { describe, expect, it } from 'vitest';
import type { ReadAlongSyncPoint } from '#lib/api/audiobooks.js';
import { followFrom, markAt, syncMarks } from './follow.js';

const point = (file: string, s: number, cfi: string): ReadAlongSyncPoint => ({
	audio_file_id: file,
	audio_seconds: s,
	ebook_file_id: 'e',
	ebook_cfi: cfi,
	position: null,
	confidence: 1
});

// Two files of 100 seconds each.
const globalFor = (file: string, s: number) => (file === 'b' ? 100 : 0) + s;

describe('syncMarks', () => {
	it('puts points from later files after earlier ones', () => {
		const marks = syncMarks(
			[point('b', 5, 'z'), point('a', 50, 'y'), point('a', 10, 'x')],
			globalFor
		);
		expect(marks).toEqual([
			{ at: 10, cfi: 'x' },
			{ at: 50, cfi: 'y' },
			{ at: 105, cfi: 'z' }
		]);
	});
});

describe('markAt', () => {
	const marks = syncMarks(
		[point('a', 10, 'x'), point('a', 50, 'y'), point('b', 5, 'z')],
		globalFor
	);
	it.each([
		[0, -1],
		[10, 0],
		[49.9, 0],
		[60, 1],
		[500, 2]
	])('at %s seconds is mark %s', (t, want) => {
		expect(markAt(marks, t)).toBe(want);
	});
	it('finds nothing without marks', () => expect(markAt([], 5)).toBe(-1));
});

describe('followFrom', () => {
	const points = [
		point('a', 40, 'epubcfi(/6/4!/4/2/1:0)'),
		point('a', 10, 'epubcfi(/6/2!/4/4/1:0)')
	];
	const files = ['a', 'b'];
	it.each([
		[
			'the matched point for the page',
			{ file_id: 'b', seconds: 7 },
			'epubcfi(/6/8!/4/2/1:0)',
			{ fileId: 'b', seconds: 7 }
		],
		[
			'the start of the audiobook for a page before the first match',
			null,
			'epubcfi(/6/2!/4/2/1:0)',
			{ fileId: 'a', seconds: 0 }
		],
		[
			'the start of the audiobook for the title page',
			null,
			'epubcfi(/6/2!/4/2)',
			{ fileId: 'a', seconds: 0 }
		],
		[
			'where the audio already is when the page cannot be placed',
			null,
			'epubcfi(/6/8!/4/2/1:0)',
			undefined
		],
		['where the audio already is without a page', null, '', undefined]
	])('starts at %s', (_, position, cfi, want) => {
		expect(followFrom(position, cfi, points, files)).toEqual(want);
	});
});
