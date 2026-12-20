import { describe, expect, it } from 'vitest';
import type { InboxItem } from '#lib/api/media-roots.js';
import {
	audioFolders,
	better,
	episodeTag,
	filterCounts,
	folderStatus,
	markDuplicates,
	toRow
} from './inbox.js';
import { tap } from './selection.js';

const ROOT = '/media/tv';
let n = 0;
function item(name: string, over: Partial<InboxItem> = {}): InboxItem {
	return {
		id: `f${++n}`,
		file_path: `${ROOT}/${name}`,
		file_name: name.split('/').pop()!,
		file_size: 1_000_000_000,
		match_status: 'review',
		interpretation: {},
		candidate: null,
		candidate_count: 0,
		available: true,
		...over
	};
}
const sev = {
	provider: 'tmdb',
	provider_id: '95396',
	title: 'Severance',
	year: 2022,
	poster_url: 'sev.jpg',
	confidence: 0.97
};
const ep = (name: string, season: number, e: number[], over: Partial<InboxItem> = {}) =>
	item(name, {
		candidate: sev,
		candidate_count: 1,
		interpretation: { season, episodes: e, raw: { resolution: '1080p' } },
		...over
	});

describe('toRow', () => {
	it.each([
		['unmatched', item('a.mkv', { match_status: 'unmatched' }), 'none', null],
		['still matching', item('b.mkv', { match_status: 'pending' }), 'busy', null],
		[
			'ambiguous',
			item('c.mkv', { match_status: 'ambiguous', candidate: sev, candidate_count: 3 }),
			'check',
			'likely'
		],
		['confident', ep('d.mkv', 2, [1]), 'ready', 'sure'],
		['shaky', ep('e.mkv', 2, [6], { candidate: { ...sev, confidence: 0.6 } }), 'check', 'likely'],
		[
			'placed by hand',
			ep('f.mkv', 2, [7], { interpretation: { season: 2, episodes: [7], placed_by_user: true } }),
			'ready',
			'you'
		]
	])('%s', (_, it_, kind, confidence) => {
		const r = toRow(it_, ROOT, 'tv');
		expect(r.kind).toBe(kind);
		expect(r.confidence).toBe(confidence);
	});

	it('reads quality, size and folder', () => {
		const r = toRow(ep('Severance S02/e1.mkv', 2, [1]), ROOT, 'tv');
		expect(r.folder).toBe('Severance S02');
		expect(r.quality).toContain('1080p');
		expect(r.titleKey).toBe('tmdb:95396');
	});
});

describe('why a file was not placed', () => {
	const none = { match_status: 'unmatched' as const };
	it.each([
		[
			'Season 01/S01E01.mkv',
			'The name says season 1 episode 1, but neither it nor its folders name a title.'
		],
		[
			'Downloads/fawlty.towers.s01e03.avi',
			'The name says "Fawlty Towers", season 1 episode 3, but the scan found no match for it.'
		],
		['Firefly/a8f3c2d1b09e.avi', 'The folder says "Firefly", but the scan found no match for it.'],
		[
			'Downloads/VID_20190108_112211.mp4',
			'The name looks like a camera or phone recording, and its folders do not name a title.'
		]
	])('%s', (path, why) => {
		const r = toRow(item(path, none), ROOT, 'tv');
		expect(r.kind).toBe('none');
		expect(r.why).toBe(why);
	});

	it('ignores the scan calling the first folder the show', () => {
		const r = toRow(
			item('Downloads/fawlty.towers.s01e03.avi', {
				...none,
				interpretation: { show_name: 'Downloads', season: 1, episodes: [3] }
			}),
			ROOT,
			'tv'
		);
		expect(r.title).toBe('Fawlty Towers');
	});
});

describe('duplicates', () => {
	const rows = markDuplicates(
		[
			ep('Severance S02E04 2160p.mkv', 2, [4], { file_size: 7e9 }),
			item('severance.s02e04.mkv', { match_status: 'unmatched', file_size: 2e9 }),
			ep('Severance S02E05.mkv', 2, [5], { file_size: 3e9 }),
			item('a.mkv', { match_status: 'unmatched', file_size: 4e9 }),
			item('copy of a.mkv', { match_status: 'unmatched', file_size: 4e9 })
		].map((i) => toRow(i, ROOT, 'tv')),
		'tv'
	);

	it('pairs the same episode, matched or not, and files of the same size', () => {
		expect(rows.map((r) => !!r.dupe)).toEqual([true, true, false, true, true]);
		expect(rows[0].dupe).toBe(rows[1].dupe);
	});

	it('prefers the bigger picture', () => {
		expect(better(rows.slice(0, 2))).toBe(rows[0]);
	});

	it('counts filters, hiding empty ones', () => {
		expect(filterCounts(rows).map((f) => [f.id, f.count])).toEqual([
			['all', 5],
			['none', 3],
			['dupe', 4],
			['ready', 2]
		]);
	});
});

it.each([
	[2, [1], 'S2 E1'],
	[2, [1, 2], 'S2 E1-E2'],
	[0, [3], 'Special E3'],
	[null, [7], 'E7'],
	[null, [], '']
])('episodeTag season %s episodes %j', (season, episodes, want) => {
	expect(episodeTag({ season, episodes })).toBe(want);
});

describe('audioFolders', () => {
	const book = (title: string) => ({
		provider: 'hardcover',
		provider_id: title,
		title,
		authors: ['Terry Pratchett'],
		cover_url: `${title}.jpg`,
		confidence: 0.95
	});
	const rows = [
		item('Pratchett/Mort 02.mp3', { candidate: book('Mort') }),
		item('Pratchett/Mort 10.mp3', { candidate: book('Mort') }),
		item('Pratchett/Mort 01.mp3', { candidate: book('Mort') }),
		item('Pratchett/Small Gods 01.mp3', { candidate: book('Small Gods') }),
		item('New Folder/Track01.mp3', { match_status: 'unmatched' })
	].map((i) => toRow(i, ROOT, 'audiobook'));

	it('groups by folder, then book, files in natural order', () => {
		const f = audioFolders(rows);
		expect(f.map((x) => x.label)).toEqual(['New Folder', 'Pratchett']);
		const p = f[1];
		expect(p.books.map((b) => b.title)).toEqual(['Mort', 'Small Gods']);
		expect(p.books[0].rows.map((r) => r.item.file_name)).toEqual([
			'Mort 01.mp3',
			'Mort 02.mp3',
			'Mort 10.mp3'
		]);
		expect(p.books[0].authors).toBe('Terry Pratchett');
	});

	it('says what each folder needs', () => {
		const f = audioFolders(rows);
		expect(folderStatus(f[0]).label).toBe("Couldn't tell");
		expect(folderStatus(f[1]).label).toBe('Check the split');
	});
});

describe('selection', () => {
	const order = ['a', 'b', 'c', 'd', 'e'];
	it('toggles one', () => {
		expect(tap([], 'b', order, null, false)).toEqual({ sel: ['b'], anchor: 'b' });
		expect(tap(['b'], 'b', order, 'b', false).sel).toEqual([]);
	});
	it('selects a run from the anchor either way', () => {
		expect(tap(['b'], 'd', order, 'b', true).sel).toEqual(['b', 'c', 'd']);
		expect(tap(['d'], 'b', order, 'd', true).sel.sort()).toEqual(['b', 'c', 'd']);
	});
});
