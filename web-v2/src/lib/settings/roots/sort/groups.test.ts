import { describe, expect, it } from 'vitest';
import type { InboxItem } from '#lib/api/media-roots.js';
import {
	biggestPile,
	clusters,
	defaultOpen,
	flatten,
	folderGroups,
	matches,
	problemGroups,
	titleGroups,
	type Group
} from './groups.js';
import { markDuplicates, toRow } from './inbox.js';
import { similar } from './similar.js';

const ROOT = '/media/tv';
const rowsOf = (paths: string[], type: 'tv' | 'movie' = 'tv') =>
	markDuplicates(
		paths.map((p, i) =>
			toRow(
				{
					id: `f${i}`,
					file_path: `${ROOT}/${p}`,
					file_name: p.split('/').pop()!,
					file_size: 2_000_000 + i,
					match_status: 'unmatched',
					interpretation: null,
					candidate: null,
					candidate_count: 0,
					available: true
				} satisfies InboxItem,
				ROOT,
				type
			)
		),
		type
	);
const shape = (g: Group): unknown => [g.label, g.all.length, g.children.map(shape)];

describe('folderGroups', () => {
	const rows = rowsOf([
		'TV/Old/Firefly/Season 1/Firefly 1x01.avi',
		'TV/Old/Firefly/Season 1/Firefly 1x02.avi',
		'TV/Old/Firefly/Season 2/Firefly 2x01.avi',
		'Downloads/ep10.mkv',
		'Downloads/ep2.mkv',
		'loose.mkv'
	]);
	const { groups, loose } = folderGroups(rows);

	it('joins folders that hold one folder, with counts', () => {
		expect(groups.map(shape)).toEqual([
			['Downloads', 2, []],
			[
				'TV/Old/Firefly',
				3,
				[
					['Season 1', 2, []],
					['Season 2', 1, []]
				]
			]
		]);
		expect(groups[1].path).toBe('TV/Old/Firefly');
		expect(groups[1].size).toBe(6_000_003);
		expect(loose.map((r) => r.item.file_name)).toEqual(['loose.mkv']);
	});

	it('sorts file names by number', () => {
		expect(groups[0].files.map((r) => r.item.file_name)).toEqual(['ep2.mkv', 'ep10.mkv']);
	});

	it('names the title once, on the outermost folder it covers', () => {
		expect(groups[1].cluster?.title).toBe('Firefly');
		expect(groups[1].children.every((c) => c.cluster === null)).toBe(true);
		expect(groups[0].cluster).toBeNull();
	});
});

describe('clusters', () => {
	it.each([
		[
			'joins spellings',
			['fawlty.towers.s01e01.avi', 'Fawlty Towers 1x02.mp4'],
			[['Fawlty Towers', null, 2]]
		],
		[
			'a yearless name joins the only year',
			['The IT Crowd (2006) S01E01.mkv', 'it.crowd.s01e02.mkv'],
			[['The IT Crowd', 2006, 2]]
		],
		[
			'two years stay apart',
			['Battlestar Galactica (1978) S01E01.mkv', 'Battlestar Galactica (2004) S01E01.mkv'],
			[
				['Battlestar Galactica', 1978, 1],
				['Battlestar Galactica', 2004, 1]
			]
		]
	])('%s', (_, paths, want) => {
		expect(clusters(rowsOf(paths)).map((c) => [c.title, c.year, c.rows.length])).toEqual(want);
	});
});

const DUMP = [
	'd/fawlty.towers.s01e02.avi',
	'd/fawlty.towers.s01e01.avi',
	'd/VID_20190108_112211.mp4',
	'd/VID_20200108_112211.mp4',
	'd/a8f3c2d1b09e.mkv',
	'd/0335b4001412.mkv',
	'd/ep1.mkv',
	'd/ep2.mkv',
	'd/asdf.mkv',
	'd/Fawlty Towers 1x01.mkv'
];

it('titleGroups turns a flat pile into titles and kinds of name', () => {
	const g = titleGroups(rowsOf(DUMP));
	expect(g.map((x) => [x.label, x.files.length])).toEqual([
		['Fawlty Towers', 3],
		['Camera and phone recordings', 2],
		['Random names', 2],
		['Named like ep1.mkv', 2],
		['No title in the name', 1]
	]);
	expect(g[0].files.map((r) => r.episodes[0])).toEqual([1, 1, 2]);
});

it('problemGroups pairs the duplicates', () => {
	const g = problemGroups(rowsOf(DUMP), 'tv');
	expect(g.map((x) => [x.label, x.all.length])).toEqual([
		["Couldn't place: no title in the name", 7],
		["Couldn't place: a title, but no match", 3],
		['Two files, one episode', 2]
	]);
	expect(g[2].children[0].label).toBe('Fawlty Towers S1 E1');
});

describe('flatten', () => {
	const rows = rowsOf(['a/1.mkv', 'a/2.mkv', 'b/3.mkv', '4.mkv']);
	const { groups, loose } = folderGroups(rows);
	it('lists only what is open, and every line id once', () => {
		expect(flatten(groups, loose, new Set()).map((l) => l.type)).toEqual([
			'group',
			'group',
			'file'
		]);
		const all = flatten(groups, loose, defaultOpen(groups, true));
		expect(all).toHaveLength(6);
		expect(new Set(all.map((l) => l.id)).size).toBe(6);
	});
	it('can open groups of groups only', () => {
		const g = problemGroups(rowsOf(DUMP), 'tv');
		expect([...defaultOpen(g, false)]).toEqual(['p:nameless', 'p:dupe']);
	});
	it('keeps big folders shut', () => {
		const big = folderGroups(
			rowsOf([...Array.from({ length: 500 }, (_, i) => `big/${i}.mkv`), 'small/1.mkv'])
		);
		expect([...defaultOpen(big.groups, true)]).toEqual(['d:small']);
	});
});

it('matches every word anywhere in the path or title', () => {
	const [r] = rowsOf(['Old/fawlty.towers.s01e02.avi']);
	expect(matches(r, ['old', 'fawlty towers'])).toBe(true);
	expect(matches(r, ['old', 'scrubs'])).toBe(false);
});

it('biggestPile speaks up only for a real pile', () => {
	expect(biggestPile(rowsOf(DUMP))).toBeNull();
	expect(biggestPile(rowsOf(Array.from({ length: 45 }, (_, i) => `d/${i}.mkv`)))).toEqual({
		folder: 'd',
		count: 45
	});
});

it('similar offers title, shape, folder and words, never the same set twice', () => {
	const rows = rowsOf(DUMP);
	expect(similar(rows, new Set(['f0'])).map((s) => [s.label, s.ids.length])).toEqual([
		['Same title: Fawlty Towers', 3],
		['Named like fawlty.towers.s01e02.avi', 2],
		['Same folder: d', 10]
	]);
	expect(similar(rows, new Set())).toEqual([]);
});
