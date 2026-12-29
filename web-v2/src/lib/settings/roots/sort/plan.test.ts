import { describe, expect, it } from 'vitest';
import type { InboxItem } from '#lib/api/media-roots.js';
import { toRow } from './inbox.js';
import {
	episodesText,
	keepBetter,
	linkIssues,
	newEpisodes,
	numberInOrder,
	parseEpisodes,
	placements,
	planGaps,
	planIssues,
	runs,
	startPlan
} from './plan.js';

const plan = (names: string[]) =>
	startPlan(
		names.map((name, i) =>
			toRow(
				{
					id: `f${i}`,
					file_path: `/tv/${name}`,
					file_name: name,
					file_size: 1000 + i,
					match_status: 'unmatched',
					interpretation: null,
					candidate: null,
					candidate_count: 0,
					available: true
				} satisfies InboxItem,
				'/tv',
				'tv'
			)
		)
	);

it.each([
	['3', [3], '3'],
	['3-5', [3, 4, 5], '3-5'],
	['3, 7', [3, 7], '3, 7'],
	['5-3', [], ''],
	['x', [], ''],
	['0', [], ''],
	['', [], '']
])('parseEpisodes(%j)', (text, want, back) => {
	expect(parseEpisodes(text)).toEqual(want);
	expect(episodesText(want)).toBe(back);
});

describe('issues and gaps', () => {
	const p = plan([
		'Show 1x01.avi',
		'Show 1x02.avi',
		'Show 1x02 720p.mkv',
		'Show 1x05.avi',
		'ep9.avi',
		'x.avi'
	]);
	const lengths = new Map([[1, 4]]);
	it('flags clashes, missing numbers and episodes past the end', () => {
		expect(Object.fromEntries(planIssues(p, lengths))).toEqual({
			f1: 'clash',
			f2: 'clash',
			f3: 'past',
			f4: 'season',
			f5: 'season'
		});
	});
	it('lists gaps up to the last episode', () => {
		expect(planGaps(p, new Map())).toEqual([{ season: 1, missing: [3, 4] }]);
		expect(planGaps(p, new Map([[1, 7]]))).toEqual([{ season: 1, missing: [3, 4, 6, 7] }]);
	});
	it('keeps the better of two files', () => {
		const kept = keepBetter(p);
		expect(kept.filter((x) => !x.include).map((x) => x.row.id)).toEqual(['f1']);
		expect(planIssues(kept, lengths).get('f2')).toBeUndefined();
	});
	it('will not send a plan with holes in it', () => {
		expect(placements(p)).toBeNull();
	});
});

it('numbers only what has no number, in order', () => {
	const p = plan(['Show 1x01.avi', 'b.avi', 'a.avi']);
	const n = numberInOrder(p, 1, 2, true);
	expect(placements(n)).toEqual([
		{ file_id: 'f0', season: 1, episodes: [1] },
		{ file_id: 'f2', season: 1, episodes: [2] },
		{ file_id: 'f1', season: 1, episodes: [3] }
	]);
});

it('runs', () => expect(runs([2, 4, 5, 6, 9])).toBe('2, 4 to 6, 9'));

describe('linking to a show in the library', () => {
	const p = plan(['Show 1x01.avi', 'Show S01E02-E03.avi', 'Show 1x04.avi', 'Show 2x01.avi']);
	it('takes one episode per file', () => {
		expect(Object.fromEntries(linkIssues(p))).toEqual({ f1: 'double' });
		expect(linkIssues(p.map((x) => ({ ...x, include: x.row.id !== 'f1' }))).size).toBe(0);
	});
	it('names the episodes the show does not have', () => {
		const known = new Map([[1, [1, 2, 3]]]);
		expect(newEpisodes(p, known)).toEqual(['S1 E4', 'S2 E1']);
		expect(newEpisodes(p, new Map([...known, [1, [1, 2, 3, 4]], [2, [1]]]))).toEqual([]);
	});
});
