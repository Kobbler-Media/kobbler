import { describe, expect, it } from 'vitest';
import type { AudioTrackFile } from '#lib/api/audiobooks.js';
import type { Book } from '#lib/api/types.js';
import { linkedMoment, playerBook, playerFiles, resumeState } from './start.js';

const track = (id: string, i: number, d: number | null, available = true): AudioTrackFile => ({
	id,
	file_index: i,
	format: 'MP3',
	file_name: id,
	file_size: 1,
	duration_seconds: d,
	release_title: null,
	available,
	lufs: -22,
	order_manual: false
});

describe('playerFiles', () => {
	it('keeps available tracks in file order', () => {
		const out = playerFiles([track('b', 1, 50), track('x', 2, 10, false), track('a', 0, null)]);
		expect(out.map((f) => [f.id, f.duration])).toEqual([
			['a', 0],
			['b', 50]
		]);
		expect(out[0].lufs).toBe(-22);
	});
});

describe('playerBook', () => {
	it('joins authors and keeps the narrator', () => {
		const b = {
			id: '1',
			title: 'T',
			authors: [
				{ id: null, name: 'A' },
				{ id: null, name: 'B' }
			],
			narrator: 'N',
			cover_url: null
		} as unknown as Book;
		expect(playerBook(b)).toEqual({
			id: '1',
			title: 'T',
			author: 'A, B',
			narrator: 'N',
			cover: null
		});
	});
});

describe('resumeState', () => {
	const files = [
		{ id: 'f1', duration: 3600 },
		{ id: 'f2', duration: 3600 }
	];
	it.each([
		[null, null],
		[{ file_id: 'f1', position_seconds: 30, progress_percent: 0 }, null],
		[{ file_id: 'zz', position_seconds: 300, progress_percent: 4 }, null],
		[{ file_id: 'f2', position_seconds: 3590, progress_percent: 100 }, null],
		[
			{ file_id: 'f2', position_seconds: 0, progress_percent: 50 },
			{ global: 3600, left: '1h 0m left', percent: 50 }
		],
		[
			{ file_id: 'f1', position_seconds: 1800, progress_percent: 25 },
			{ global: 1800, left: '1h 30m left', percent: 25 }
		]
	])('%j -> %j', (pos, want) => {
		expect(resumeState(pos, files)).toEqual(want);
	});
});

describe('linkedMoment', () => {
	const files = [
		{ id: 'f1', duration: 3600 },
		{ id: 'f2', duration: 3600 }
	];
	it.each([
		['', null],
		['?t=75', { fileId: 'f1', seconds: 75 }],
		['?file=f2&t=75', { fileId: 'f2', seconds: 75 }],
		['?file=gone&t=75', null],
		['?file=f2', null],
		['?t=abc', null],
		['?t=-4', null],
		['?tab=text', null]
	])('%s -> %j', (q, want) => {
		expect(linkedMoment(new URLSearchParams(q), files)).toEqual(want);
	});
});
