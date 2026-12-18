import { describe, expect, it } from 'vitest';
import type { UnifiedChapter } from '#lib/api/types.js';
import {
	append,
	changedFiles,
	drafts,
	move,
	moveStart,
	payload,
	problem,
	remove,
	splitAt,
	type Draft
} from './chapterEdit.js';

const d = (key: string, file: string, start: number, end: number, title = key): Draft => ({
	key,
	file_id: file,
	file_path: file,
	title,
	start,
	end
});
const base = [d('a', 'f1', 0, 100), d('b', 'f1', 100, 200), d('c', 'f2', 0, 50)];

describe('chapter drafts', () => {
	it('loads one source only', () => {
		const u = (id: string, source: string) =>
			({
				id,
				file_id: 'f',
				file_path: 'p',
				title: null,
				start_seconds: 0,
				end_seconds: 1,
				source
			}) as UnifiedChapter;
		expect(drafts([u('1', 'embedded'), u('2', 'detected')], 'detected').map((x) => x.key)).toEqual([
			'2'
		]);
	});

	it('appends after the last chapter of the file', () => {
		const out = append(base, 'f1', 'f1', 300);
		expect(out.map((x) => [x.file_id, x.start, x.end])).toEqual([
			['f1', 0, 100],
			['f1', 100, 200],
			['f1', 200, 300],
			['f2', 0, 50]
		]);
		expect(append([], 'f9', 'f9').map((x) => [x.start, x.end])).toEqual([[0, 300]]);
	});

	it.each([
		[
			150,
			[
				[0, 100],
				[100, 150],
				[150, 200]
			]
		],
		[
			0.5,
			[
				[0, 0.5],
				[0.5, 100],
				[100, 200]
			]
		],
		[
			250,
			[
				[0, 100],
				[100, 250],
				[250, 251]
			]
		]
	])('splits at %d', (at, want) => {
		const out = splitAt(base, 'f1', 'f1', at).filter((x) => x.file_id === 'f1');
		expect(out.map((x) => [x.start, x.end])).toEqual(want);
	});

	it('moves only within a file', () => {
		expect(move(base, 'b', -1).map((x) => x.key)).toEqual(['b', 'a', 'c']);
		expect(move(base, 'b', 1)).toBe(base);
		expect(move(base, 'a', -1)).toBe(base);
	});

	it.each([
		[d('x', 'f', 0, 10), null],
		[d('x', 'f', 10, 10), 'Ends before it starts'],
		[d('x', 'f', NaN, 10), 'Start must be a time']
	])('problem(%j)', (x, want) => expect(problem(x)).toBe(want));

	it('builds the per-file payload with fresh indexes and blank titles as null', () => {
		expect(payload([d('a', 'f', 0, 5, '  '), d('b', 'f', 5, 9, 'Two')], 'f')).toEqual([
			{ chapter_index: 0, title: null, start_seconds: 0, end_seconds: 5 },
			{ chapter_index: 1, title: 'Two', start_seconds: 5, end_seconds: 9 }
		]);
	});

	it('reports changed files, including emptied ones', () => {
		expect(changedFiles(base, base)).toEqual([]);
		expect(changedFiles(base, remove(base, 'c'))).toEqual(['f2']);
		expect(
			changedFiles(
				base,
				base.map((x) => (x.key === 'a' ? { ...x, title: 'New' } : x))
			)
		).toEqual(['f1']);
	});
});

describe('moveStart', () => {
	const spans = (list: Draft[]) => list.map((x) => [x.key, x.start, x.end]);
	it.each([
		[
			'takes the previous chapter end along',
			'b',
			92.5,
			[
				['a', 0, 92.5],
				['b', 92.5, 200],
				['c', 0, 50]
			]
		],
		[
			'moves the first chapter alone',
			'a',
			3,
			[
				['a', 3, 100],
				['b', 100, 200],
				['c', 0, 50]
			]
		],
		[
			'leaves other files alone',
			'c',
			4,
			[
				['a', 0, 100],
				['b', 100, 200],
				['c', 4, 50]
			]
		]
	])('%s', (_, key, to, want) => expect(spans(moveStart(base, key, to))).toEqual(want));

	it('leaves a gap the listener made on purpose', () => {
		const gapped = [d('a', 'f1', 0, 90), d('b', 'f1', 100, 200)];
		expect(spans(moveStart(gapped, 'b', 95))).toEqual([
			['a', 0, 90],
			['b', 95, 200]
		]);
	});
});
